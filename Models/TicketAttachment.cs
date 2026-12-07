namespace BugFix.Api.Models;

public sealed class TicketAttachment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? HistoryEntryId { get; set; }
    public TicketHistoryEntry? HistoryEntry { get; set; }
    public Guid? DraftOwnerId { get; set; }
    public Tester? DraftOwner { get; set; }
    public DateTime? DraftExpiresAtUtc { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public int SizeBytes { get; set; }
    public byte[] Content { get; set; } = Array.Empty<byte>();
}   