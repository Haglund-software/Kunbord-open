using backend.Models;

namespace backend.Features;

/// <summary>Default boards for new workspaces. The palette is <see cref="DefaultColors"/>.</summary>
public static class DatabaseDefaults
{
    /// <summary>
    /// One row for template seeding: localized <see cref="Board"/> text plus a stable English key for colour lookup.
    /// </summary>
    /// <param name="Board">Plaintext name and description (encrypted before persistence).</param>
    /// <param name="ColorLabelKey">English column label matching the BoardEndpoints stripe colour map keys.</param>
    public readonly record struct TemplateBoardRow(Board Board, string ColorLabelKey);

    public static IReadOnlyList<TemplateBoardRow> GetDefault3Boards(BoardTemplateLocale locale)
    {
        var item1Id = Guid.CreateVersion7();
        var item2Id = Guid.CreateVersion7();
        var item3Id = Guid.CreateVersion7();

        var (n1, d1) = Text3Col(0, locale);
        var (n2, d2) = Text3Col(1, locale);
        var (n3, d3) = Text3Col(2, locale);

        return
        [
            new TemplateBoardRow(
                new Board
                {
                    Id = item1Id,
                    Name = n1,
                    Description = d1,
                    PreviousBoard = null
                },
                "To do"),
            new TemplateBoardRow(
                new Board
                {
                    Id = item2Id,
                    Name = n2,
                    Description = d2,
                    PreviousBoard = item1Id
                },
                "In Progress"),
            new TemplateBoardRow(
                new Board
                {
                    Id = item3Id,
                    Name = n3,
                    Description = d3,
                    PreviousBoard = item2Id
                },
                "Completed"),
        ];
    }

    public static IReadOnlyList<TemplateBoardRow> GetDefault4Boards(BoardTemplateLocale locale)
    {
        var item1Id = Guid.CreateVersion7();
        var item2Id = Guid.CreateVersion7();
        var item3Id = Guid.CreateVersion7();
        var item4Id = Guid.CreateVersion7();

        var (n1, d1) = Text4Col(0, locale);
        var (n2, d2) = Text4Col(1, locale);
        var (n3, d3) = Text4Col(2, locale);
        var (n4, d4) = Text4Col(3, locale);

        return
        [
            new TemplateBoardRow(
                new Board
                {
                    Id = item1Id,
                    Name = n1,
                    Description = d1,
                    PreviousBoard = null
                },
                "Backlog"),
            new TemplateBoardRow(
                new Board
                {
                    Id = item2Id,
                    Name = n2,
                    Description = d2,
                    PreviousBoard = item1Id
                },
                "In Progress"),
            new TemplateBoardRow(
                new Board
                {
                    Id = item3Id,
                    Name = n3,
                    Description = d3,
                    PreviousBoard = item2Id
                },
                "Review"),
            new TemplateBoardRow(
                new Board
                {
                    Id = item4Id,
                    Name = n4,
                    Description = d4,
                    PreviousBoard = item3Id
                },
                "Completed"),
        ];
    }

    /// <summary>Column index 0 = todo, 1 = in progress, 2 = completed.</summary>
    private static (string Name, string Description) Text3Col(int column, BoardTemplateLocale locale) =>
        locale switch
        {
            BoardTemplateLocale.En => column switch
            {
                0 => ("To do", "Tasks to be scheduled"),
                1 => ("In Progress", "Currently active tasks"),
                2 => ("Completed", "Completed tasks"),
                _ => throw new ArgumentOutOfRangeException(nameof(column))
            },
            BoardTemplateLocale.No => column switch
            {
                0 => ("Å gjøre", "Oppgaver som skal planlegges"),
                1 => ("Pågår", "Oppgaver under arbeid"),
                2 => ("Fullført", "Fullførte oppgaver"),
                _ => throw new ArgumentOutOfRangeException(nameof(column))
            },
            _ => throw new ArgumentOutOfRangeException(nameof(locale), locale,
                "Unsupported board template locale."),
        };

    /// <summary>Column index 0 = backlog, 1 = in progress, 2 = review, 3 = completed.</summary>
    private static (string Name, string Description) Text4Col(int column, BoardTemplateLocale locale) =>
        locale switch
        {
            BoardTemplateLocale.En => column switch
            {
                0 => ("Backlog", "Tasks to be scheduled"),
                1 => ("In Progress", "Currently active tasks"),
                2 => ("Review", "Tasks pending review"),
                3 => ("Completed", "Finished tasks"),
                _ => throw new ArgumentOutOfRangeException(nameof(column))
            },
            BoardTemplateLocale.No => column switch
            {
                0 => ("Oppgavekø", "Oppgaver som skal planlegges"),
                1 => ("Pågår", "Oppgaver under arbeid"),
                2 => ("Til gjennomgang", "Oppgaver som venter på gjennomgang"),
                3 => ("Fullført", "Ferdigstilte oppgaver"),
                _ => throw new ArgumentOutOfRangeException(nameof(column))
            },
            _ => throw new ArgumentOutOfRangeException(nameof(locale), locale,
                "Unsupported board template locale."),
        };
}
