using System.ComponentModel.DataAnnotations;

namespace BugFix.Api.Views.Tickets;

public sealed class SubmitTicketRequest
{
    [Required(ErrorMessage = "Укажите версию тикета.")]
    public Guid? Version { get; init; }

    [Required(ErrorMessage = "Укажите релиз, в котором исправлен баг.")]
    [StringLength(100, ErrorMessage = "Релиз должен содержать не более 100 символов.")]
    public string Release { get; init; } = string.Empty;

    [Required(ErrorMessage = "Добавьте ссылки на коммиты или MR.")]
    [MinLength(1, ErrorMessage = "Добавьте хотя бы одну ссылку на коммит или MR.")]
    [MaxLength(10, ErrorMessage = "Можно добавить до 10 ссылок.")]
    public List<string>? CommitLinks { get; init; }
}