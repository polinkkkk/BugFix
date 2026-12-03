namespace BugFix.Api.Models;

public sealed class Ticket
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProjectId { get; set; }
    public Project Project { get; set; } = null!;
    public Guid AuthorId { get; set; }
    public Tester Author { get; set; } = null!;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string StepsToReproduce { get; set; } = string.Empty;
    public int Priority { get; set; }
    public DateOnly Deadline { get; set; }
    public TicketStatus Status { get; set; } = TicketStatus.New;
    public DateTime CreatedAtUtc { get; set; }
    public ICollection<TicketHistoryEntry> History { get; set; } = new List<TicketHistoryEntry>();
    public Guid Version { get; set; } = Guid.NewGuid();
    public ICollection<TicketAssignment> Assignments { get; set; } = new List<TicketAssignment>();
    public string? Release { get; set; }
    public string[] CommitLinks { get; set; } = Array.Empty<string>();
}