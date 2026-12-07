using System.ComponentModel.DataAnnotations;

namespace BugFix.Api.Views.Tickets;

public sealed class UploadTicketAttachmentRequest
{
    [Required(ErrorMessage = "Выберите файл.")]
    public IFormFile? File { get; init; }
}