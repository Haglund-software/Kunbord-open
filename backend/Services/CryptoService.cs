using System.Security.Cryptography;
using System.Text;

namespace backend.Services;

/// <summary>
/// Envelope encryption. Each workspace and user profile has a random data key, stored in its <c>DataKey</c> column
/// encrypted ("wrapped") with a master key from <c>ENCRYPTION_MASTER_KEY_{n}</c>. Content is encrypted with the data
/// key, so rotating a master key only re-wraps the data keys (<see cref="RewrapDataKey"/>), not the content.
/// <para>Wrapped data key: version(1) || nonce(12) || tag(16) || encrypted key(32).</para>
/// <para>Encrypted value: nonce(12) || tag(16) || ciphertext, base64.</para>
/// </summary>
public class CryptoService : ICryptoService
{
    private const int NonceSize = 12;
    private const int TagSize = 16;
    private const int KeySize = 32;

    // Wrapped data key layout: [version][nonce][tag][encrypted key], 61 bytes in total.
    private const int WrappedNonceOffset = 1;
    private const int WrappedTagOffset = WrappedNonceOffset + NonceSize;
    private const int WrappedKeyOffset = WrappedTagOffset + TagSize;
    public const int WrappedKeySize = WrappedKeyOffset + KeySize;

    public const int UsernameHashSize = HMACSHA256.HashSizeInBytes;

    /// <summary>Master keys by version: <c>ENCRYPTION_MASTER_KEY_{n}</c> is version n.</summary>
    private readonly Dictionary<byte, byte[]> _masterKeys = [];

    /// <summary>The version that wraps new and re-wrapped data keys: the highest one configured.</summary>
    private readonly byte _currentVersion;

    /// <summary>Keys <see cref="HashUsername"/>. Not a master key: those change on rotation, and hashes must not.</summary>
    private readonly byte[] _blindIndexKey;

    /// <summary>
    /// Keys <see cref="HashEmail"/>. Derived from the blind index key: with that key itself, a username that is
    /// somebody's email address would get the same hash as the email, and show who it belongs to.
    /// </summary>
    private readonly byte[] _emailIndexKey;

    public CryptoService(IConfiguration configuration)
    {
        // A wrapped key stores its version in one byte, so versions run from 1 to 255. Gaps are fine: after a
        // rotation only ENCRYPTION_MASTER_KEY_2 may be left.
        for (var version = 1; version <= byte.MaxValue; version++)
        {
            var base64Key = configuration[$"ENCRYPTION_MASTER_KEY_{version}"];
            if (string.IsNullOrEmpty(base64Key)) continue;

            var key = Convert.FromBase64String(base64Key);
            if (key.Length != KeySize)
                throw new InvalidOperationException($"ENCRYPTION_MASTER_KEY_{version} must decode to exactly 32 bytes.");
            _masterKeys[(byte)version] = key;
        }

        if (_masterKeys.Count == 0)
            throw new InvalidOperationException(
                "No ENCRYPTION_MASTER_KEY_{n} is configured. Start with ENCRYPTION_MASTER_KEY_1 "
                + "(it replaces ENCRYPTION_MASTER_KEY, which is no longer read).");

        // Adding a higher version switches new keys over to it at once, so every running instance needs that
        // master key before any of them starts using it.
        _currentVersion = _masterKeys.Keys.Max();

        var blindIndexKey = configuration["ENCRYPTION_BLIND_INDEX_KEY"];
        if (string.IsNullOrEmpty(blindIndexKey))
            throw new InvalidOperationException("ENCRYPTION_BLIND_INDEX_KEY is not configured.");

        _blindIndexKey = Convert.FromBase64String(blindIndexKey);
        if (_blindIndexKey.Length != KeySize)
            throw new InvalidOperationException("ENCRYPTION_BLIND_INDEX_KEY must decode to exactly 32 bytes.");

        _emailIndexKey = HKDF.DeriveKey(
            HashAlgorithmName.SHA256, _blindIndexKey, KeySize, info: "Kunbord email index"u8.ToArray());
    }

    public bool HasMasterKey(byte version) => _masterKeys.ContainsKey(version);

    // The same username always gives the same hash, which is what lets a unique index compare them. It is keyed so
    // that someone holding only the database cannot test guesses against it.
    public byte[] HashUsername(string username) =>
        HMACSHA256.HashData(_blindIndexKey, Encoding.UTF8.GetBytes(username));

    public string HashEmail(string normalizedEmail) =>
        Convert.ToBase64String(HMACSHA256.HashData(_emailIndexKey, Encoding.UTF8.GetBytes(normalizedEmail)));

    public byte[] CreateDataKey() => Wrap(RandomNumberGenerator.GetBytes(KeySize));

    // A key already on the current version comes back as the same array, so EF Core sees no change to save.
    public byte[] RewrapDataKey(byte[] dataKey) =>
        dataKey.Length == WrappedKeySize && dataKey[0] == _currentVersion ? dataKey : Wrap(Unwrap(dataKey));

    public string Encrypt(string plaintext, byte[] dataKey)
    {
        if (string.IsNullOrEmpty(plaintext)) return plaintext;

        var plaintextBytes = Encoding.UTF8.GetBytes(plaintext);

        // Format: nonce(12) || tag(16) || ciphertext, written straight into their slots like Wrap does.
        var result = new byte[NonceSize + TagSize + plaintextBytes.Length];
        var nonce = result.AsSpan(0, NonceSize);
        RandomNumberGenerator.Fill(nonce);

        // Unwrapped on every call instead of cached: it is one small AES-GCM decrypt, and the plain data key
        // never ends up in a cache. It is zeroed straight after use rather than left for the GC.
        var key = Unwrap(dataKey);
        try
        {
            using var aes = new AesGcm(key, TagSize);
            aes.Encrypt(
                nonce,
                plaintextBytes,
                result.AsSpan(NonceSize + TagSize),
                result.AsSpan(NonceSize, TagSize));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(key);
        }

        return Convert.ToBase64String(result);
    }

    public string Decrypt(string ciphertext, byte[] dataKey)
    {
        if (string.IsNullOrEmpty(ciphertext)) return ciphertext;

        var data = Convert.FromBase64String(ciphertext);
        if (data.Length < NonceSize + TagSize)
            throw new CryptographicException("The encrypted value is too short.");

        var plaintext = new byte[data.Length - NonceSize - TagSize];
        var key = Unwrap(dataKey);
        try
        {
            using var aes = new AesGcm(key, TagSize);
            aes.Decrypt(
                data.AsSpan(0, NonceSize),
                data.AsSpan(NonceSize + TagSize),
                data.AsSpan(NonceSize, TagSize),
                plaintext);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(key);
        }

        return Encoding.UTF8.GetString(plaintext);
    }

    /// <summary>
    /// Encrypts a plain data key with the current master key and prefixes that key's version. Zeroes
    /// <paramref name="key"/> afterwards: every caller passes a plain key it has no further use for.
    /// </summary>
    private byte[] Wrap(byte[] key)
    {
        var wrapped = new byte[WrappedKeySize];
        wrapped[0] = _currentVersion;
        var nonce = wrapped.AsSpan(WrappedNonceOffset, NonceSize);
        RandomNumberGenerator.Fill(nonce);

        // Writes the encrypted key and tag straight into their slots in the wrapped array.
        try
        {
            using var aes = new AesGcm(_masterKeys[_currentVersion], TagSize);
            aes.Encrypt(
                nonce,
                key,
                wrapped.AsSpan(WrappedKeyOffset, KeySize),
                wrapped.AsSpan(WrappedTagOffset, TagSize));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(key);
        }

        return wrapped;
    }

    /// <summary>
    /// The plain data key inside <paramref name="dataKey"/>, decrypted with the master key its version byte names.
    /// Throws <see cref="CryptographicException"/> for a malformed key, an unconfigured version or a wrong master key.
    /// </summary>
    private byte[] Unwrap(byte[] dataKey)
    {
        if (dataKey.Length != WrappedKeySize)
            throw new CryptographicException("The workspace data key has the wrong length.");

        var version = dataKey[0];
        if (!_masterKeys.TryGetValue(version, out var masterKey))
            throw new CryptographicException(
                $"Master key version {version} (ENCRYPTION_MASTER_KEY_{version}) is not configured.");

        var key = new byte[KeySize];
        using var aes = new AesGcm(masterKey, TagSize);
        aes.Decrypt(
            dataKey.AsSpan(WrappedNonceOffset, NonceSize),
            dataKey.AsSpan(WrappedKeyOffset, KeySize),
            dataKey.AsSpan(WrappedTagOffset, TagSize),
            key);
        return key;
    }
}
