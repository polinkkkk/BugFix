using BugFix.Api.Views.Projects.Dtos;

namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketDetailsDto(
    Guid Id,
    Guid ProjectId,
    string Name,
    string Description,
    string StepsToReproduce,
    int Priority,
    DateOnly Deadline,
    string Status,
    DateTime CreatedAtUtc,
    bool IsOverdue,
    ProjectMemberDto Author,
    IReadOnlyList<TicketHistoryEntryDto> History
);