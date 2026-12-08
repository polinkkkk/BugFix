namespace BugFix.Api.Models;

public sealed class Notification
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid RecipientUserId { get; set; }

    public Guid ProjectId { get; set; }
    public Project Project { get; set; } = null!;

    public Guid? TicketHistoryEntryId { get; set; }
    public TicketHistoryEntry? TicketHistoryEntry { get; set; }

    public string Type { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;

    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ReadAtUtc { get; set; }
}