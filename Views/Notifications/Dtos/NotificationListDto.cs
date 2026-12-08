namespace BugFix.Api.Views.Notifications.Dtos;

public sealed record NotificationListDto(
    int UnreadCount,
    IReadOnlyList<NotificationDto> Items
);