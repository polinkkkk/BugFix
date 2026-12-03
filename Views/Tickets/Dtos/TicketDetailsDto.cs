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
)
{
    public Guid Version { get; init; }
    public IReadOnlyList<ProjectMemberDto> Assignments { get; init; } = Array.Empty<ProjectMemberDto>();
    public string? Release { get; init; }
    public IReadOnlyList<string> CommitLinks { get; init; } = Array.Empty<string>();
}