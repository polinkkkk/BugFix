using BugFix.Api.Views.Projects.Dtos;

namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketListItemDto(
    Guid Id,
    string Name,
    int Priority,
    DateOnly Deadline,
    string Status,
    DateTime CreatedAtUtc,
    bool IsOverdue,
    ProjectMemberDto Author
);