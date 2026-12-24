using System.Security.Cryptography;

// Dev, from repo root: dotnet run GetMasterEncryptionKey.cs (no .csproj).

var masterKey = RandomNumberGenerator.GetBytes(32);
var base64Key = Convert.ToBase64String(masterKey);
var blindIndexKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));


Console.WriteLine("Generated secrets (set these as environment variables):");
Console.WriteLine();
Console.WriteLine($"ENCRYPTION_MASTER_KEY_1={base64Key}");
Console.WriteLine($"ENCRYPTION_BLIND_INDEX_KEY={blindIndexKey}");
Console.WriteLine();
Console.WriteLine("ENCRYPTION_MASTER_KEY_1: 32-byte master key for CryptoService (must decode to exactly 32 bytes).");
Console.WriteLine("When rotating, set the new key as the next version instead (ENCRYPTION_MASTER_KEY_2, ...); see Docs/backend.md.");
Console.WriteLine("ENCRYPTION_BLIND_INDEX_KEY: 32-byte key for the username and email hashes. Set it once and keep it; see Docs/backend.md.");
Console.WriteLine();
Console.WriteLine("Already have an ENCRYPTION_MASTER_KEY_1? Keep it and copy only what you are missing: replacing it makes existing data unreadable.");
Console.WriteLine();
