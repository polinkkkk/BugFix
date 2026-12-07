using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace BugFix.Api.Views.Tickets;

public sealed class CreateTicketRequest
{
    [Required(ErrorMessage = "Укажите название тикета.")]
    [StringLength(200)]
    public string Name { get; init; } = string.Empty;

    [Required(ErrorMessage = "Опишите проблему.")]
    [StringLength(10000)]
    public string Description { get; init; } = string.Empty;

    [Required(ErrorMessage = "Укажите шаги воспроизведения.")]
    [StringLength(10000)]
    public string StepsToReproduce { get; init; } = string.Empty;

    [Required(ErrorMessage = "Укажите приоритет.")]
    [Range(1, 3, ErrorMessage = "Приоритет должен быть от 1 до 3.")]
    public int? Priority { get; init; }

    [Required(ErrorMessage = "Укажите дедлайн.")]
    public DateOnly? Deadline { get; init; }

    [JsonIgnore]
    public List<IFormFile>? Attachments { get; init; }

    public List<Guid>? AttachmentIds { get; init; }
}