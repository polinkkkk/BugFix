using BugFix.Api.Data;
using BugFix.Api.Models;
using BugFix.Api.Views.Notifications.Dtos;
using Microsoft.EntityFrameworkCore;

namespace BugFix.Api.Services.Notifications;

public sealed class NotificationService(ContextDB db) : INotificationService
{
    public async Task<NotificationListDto> GetAllAsync(Guid userId, int offset, int limit)
    {
        var query = ForUser(userId).AsNoTracking();

        var unreadCount = await query.CountAsync(notification => notification.ReadAtUtc == null);

        var items = await query
            .OrderByDescending(notification => notification.CreatedAtUtc)
            .ThenByDescending(notification => notification.Id)
            .Skip(offset)
            .Take(limit)
            .Select(notification => new NotificationDto(
                notification.Id,
                notification.Type,
                notification.Message,
                notification.ProjectId,
                notification.Project.Name,
                notification.TicketHistoryEntry == null
                    ? null
                    : notification.TicketHistoryEntry.TicketId,
                notification.TicketHistoryEntryId,
                notification.CreatedAtUtc,
                notification.ReadAtUtc))
            .ToListAsync();

        return new NotificationListDto(unreadCount, items);
    }

    public async Task<bool> MarkAsReadAsync(Guid userId, Guid notificationId)
    {
        var nowUtc = DateTime.UtcNow;

        var updatedCount = await ForUser(userId)
            .Where(notification => notification.Id == notificationId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(
                notification => notification.ReadAtUtc,
                notification => notification.ReadAtUtc ?? nowUtc)
            );

        return updatedCount > 0;
    }

    private IQueryable<Notification> ForUser(Guid userId)
    {
        return db.Notifications.Where(notification =>
            notification.RecipientUserId == userId &&
            notification.Project.Members.Any(member => member.UserId == userId));
    }
}