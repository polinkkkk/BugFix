using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using BugFix.Api.Services.Notifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BugFix.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/notifications")]
public sealed class NotificationsController(INotificationService notificationService) : ControllerBase
{
    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetAll([FromQuery, Range(0, int.MaxValue)] int offset = 0, [FromQuery, Range(1, 100)] int limit = 30)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await notificationService.GetAllAsync(userId, offset, limit);

        return Ok(result);
    }

    [HttpPatch("{notificationId:guid}/read")]
    public async Task<IActionResult> MarkAsRead(Guid notificationId)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var found = await notificationService.MarkAsReadAsync(userId, notificationId);

        return found ? NoContent() : NotFound();
    }

    [HttpPatch("read-all")]
    public async Task<IActionResult> MarkAllAsRead()
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        await notificationService.MarkAllAsReadAsync(userId);
        return NoContent();
    }

    private bool TryGetUserId(out Guid userId)
    {
        return Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);
    }
}
