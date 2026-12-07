using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace BugFix.Api.Views.Tickets;

public sealed class ReturnTicketRequest
{
    [Required(ErrorMessage = "Укажите версию тикета.")]
    public Guid? Version { get; init; }

    [Required(ErrorMessage = "Укажите причину возврата на доработку.")]
    [StringLength(9000, ErrorMessage = "Комментарий должен содержать не более 9000 символов.")]
    public string Comment { get; init; } = string.Empty;

    [JsonIgnore]
    public List<IFormFile>? Attachments { get; init; }
}