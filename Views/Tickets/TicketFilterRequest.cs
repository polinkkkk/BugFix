using System.ComponentModel.DataAnnotations;
using BugFix.Api.Models;

namespace BugFix.Api.Views.Tickets;

public sealed class TicketFilterRequest
{
    public TicketStatus? Status { get; init; }

    [Range(1, 3, ErrorMessage = "Приоритет должен быть от 1 до 3.")]
    public int? Priority { get; init; }

    public Guid? AssigneeId { get; init; }

    public string? Name { get; init; }
}