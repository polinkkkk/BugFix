using BugFix.Api.Views.Notifications.Dtos;

namespace BugFix.Api.Services.Notifications;

public interface INotificationService
{
    Task<NotificationListDto> GetAllAsync(Guid userId, int offset, int limit);

    Task<bool> MarkAsReadAsync(Guid userId, Guid notificationId);

    Task MarkAllAsReadAsync(Guid userId);
}
