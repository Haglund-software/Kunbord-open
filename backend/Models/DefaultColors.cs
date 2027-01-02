namespace backend.Models;

/// <summary>
/// The seeded <see cref="Color"/> rows. Ids are stable: keep them in sync with
/// <c>frontend/src/data/staticColor.json</c> and <c>staticColorDEV.json</c>.
/// </summary>
public static class DefaultColors
{
    public static readonly Color Blue = Seed("019e44cb-41bd-77a3-a94e-71255391c5bc", "Blue", "#3498db");
    public static readonly Color Green = Seed("019e44cb-dd5d-75fa-b653-c436769dc8f8", "Green", "#2ecc71");
    public static readonly Color Magenta = Seed("019e44cb-fbba-7354-a97c-ec496bb72b93", "Magenta", "#CC2E8A");
    public static readonly Color Red = Seed("019e44cc-17e2-7064-bbe0-3e8234486ed2", "Red", "#e74c3c");
    public static readonly Color Sea = Seed("019e44cc-2e17-7f2f-892b-0c7e2db061a7", "Sea", "#16a085");
    public static readonly Color Purple = Seed("019e44cc-4d44-7930-bfbb-5a85a289d1bf", "Purple", "#7F2BCF");
    public static readonly Color Olive = Seed("019e44cc-6a16-7d1b-af89-bfca04093b47", "Olive", "#CCBF2E");
    public static readonly Color Gray = Seed("019e44cf-98c1-786e-bec3-891b90db4a60", "Gray", "#7f8c8d");
    public static readonly Color Orange = Seed("019e44cf-c442-766a-b413-10d4853983d0", "Orange", "#e67e22");

    /// <summary>Named after its Chakra palette.</summary>
    public static readonly Color Teal = Seed("019e44d0-3a51-7c8e-9b2f-6d14a7c3e5f2", "Teal", "#14b8a6");

    public static readonly Color Yellow = Seed("01a2d1b2-57a7-7f22-9722-557e036b4ddd", "Yellow", "#facc15");
    public static readonly Color Pink = Seed("01a2d1b2-57a7-7f22-9722-557fcc9e48bb", "Pink", "#f472b6");
    public static readonly Color Cyan = Seed("01a2d1b2-57a7-7f22-9722-5580ab31ac43", "Cyan", "#22d3ee");
    public static readonly Color Cobalt = Seed("01a2d1b2-57a7-7f22-9722-55812a21deda", "Cobalt", "#2563eb");
    public static readonly Color Lime = Seed("01a2d1b2-57a7-7f22-9722-558220b7cd46", "Lime", "#a3e635");
    public static readonly Color Brown = Seed("01a2d1b2-57a7-7f22-9722-5583428de82a", "Brown", "#8d5a3b");
    public static readonly Color Crimson = Seed("01a2d1b2-57a7-7f22-9722-55840b546fe5", "Crimson", "#be123c");
    public static readonly Color Forest = Seed("01a2d1b2-57a7-7f22-9722-55854241e998", "Forest", "#1e7a3c");

    public static IReadOnlyList<Color> All { get; } =
    [
        Blue, Green, Magenta, Red, Sea, Purple, Olive, Gray, Orange, Teal,
        Yellow, Pink, Cyan, Cobalt, Lime, Brown, Crimson, Forest,
    ];

    private static Color Seed(string id, string name, string hexCode) =>
        new() { Id = new Guid(id), Name = name, HexCode = hexCode };
}
