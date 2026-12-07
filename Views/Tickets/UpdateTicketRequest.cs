using System.ComponentModel.DataAnnotations;

namespace BugFix.Api.Views.Tickets;

public sealed class UpdateTicketRequest
{
    [Required(ErrorMessage = "Укажите версию тикета.")]
    public Guid? Version { get; init; }

    [Required(ErrorMessage = "Выберите приоритет.")]
    [Range(1, 3, ErrorMessage = "Приоритет должен быть от 1 до 3.")]
    public int? Priority { get; init; }

    [Required(ErrorMessage = "Укажите дедлайн.")]
    public DateOnly? Deadline { get; init; }

    [MaxLength(50, ErrorMessage = "Можно назначить до 50 разработчиков.")]
    public List<Guid>? DeveloperIds { get; init; }

    [StringLength(2000, ErrorMessage = "Основание изменения не должно превышать 2000 символов.")]
    public string? ChangeReason { get; init; }
}