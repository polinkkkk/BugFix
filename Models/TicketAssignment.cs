namespace BugFix.Api.Models;

public sealed class TicketAssignment
{
    public Guid TicketId { get; set; }

    public Ticket Ticket { get; set; } = null!;

    public Guid DeveloperId { get; set; }

    public Developer Developer { get; set; } = null!;
}