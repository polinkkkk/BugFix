using BugFix.Api.Data;
using BugFix.Api.Models;
using BugFix.Api.Views.Projects;
using BugFix.Api.Views.Projects.Dtos;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace BugFix.Api.Services.Projects;

public sealed class ProjectService : IProjectService
{
    private readonly ContextDB _db;

    public ProjectService(ContextDB db)
    {
        _db = db;
    }

    public async Task<CreateProjectResult> CreateProjectAsync(Guid userId, CreateProjectRequest request)
    {
        var user = await _db.Users
            .AsNoTracking()
            .SingleOrDefaultAsync(user => user.Id == userId);

        if (user is null)
        {
            return new CreateProjectResult
            {
                UserNotFound = true
            };
        }

        if (user.IsTeacher)
        {
            return new CreateProjectResult
            {
                IsForbidden = true
            };
        }

        var name = request.Name.Trim();
        var repositoryUrl = request.RepositoryUrl.Trim();

        var nameExists = await _db.Projects
            .AnyAsync(project => project.Name == name);

        if (nameExists)
        {
            return new CreateProjectResult
            {
                IsConflict = true
            };
        }

        var project = new Project
        {
            Name = name,
            RepositoryUrl = repositoryUrl
        };

        project.Members.Add(new TeamLead
        {
            ProjectId = project.Id,
            UserId = user.Id
        });

        _db.Projects.Add(project);

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "IX_Projects_Name"
            })
        {
            return new CreateProjectResult
            {
                IsConflict = true
            };
        }

        return new CreateProjectResult
        {
            Project = new ProjectDto(
                project.Id,
                project.Name,
                project.RepositoryUrl
            )
        };
    }

    public async Task<List<ProjectListItemDto>> GetMyProjectsAsync(Guid userId)
    {
        return await _db.ProjectMembers
            .AsNoTracking()
            .Where(member => member.UserId == userId)
            .OrderBy(member => member.Project.Name)
            .ThenBy(member => member.ProjectId)
            .Select(member => new ProjectListItemDto(
                member.ProjectId,
                member.Project.Name,
                member.Project.RepositoryUrl,
                EF.Property<string>(member, "Role")
            ))
            .ToListAsync();
    }

    public async Task<ProjectDetailsDto?> GetProjectByIdAsync(Guid projectId,Guid userId)
    {
        return await _db.ProjectMembers
            .AsNoTracking()
            .Where(member =>
                member.ProjectId == projectId &&
                member.UserId == userId)
            .Select(member => new ProjectDetailsDto(
                member.ProjectId,
                member.Project.Name,
                member.Project.RepositoryUrl,
                EF.Property<string>(member, "Role"),
                member.Project.Members
                    .OrderBy(projectMember => projectMember.User.UserName)
                    .ThenBy(projectMember => projectMember.Id)
                    .Select(projectMember => new ProjectMemberDto(
                        projectMember.Id,
                        projectMember.UserId,
                        projectMember.User.UserName!,
                        EF.Property<string>(projectMember, "Role")))
                    .ToList()))
            .SingleOrDefaultAsync();
    }

    public async Task<ProjectOperationResult<ProjectDto>> UpdateAsync(Guid projectId, Guid userId, UpdateProjectRequest request)
    {
        var access = await GetManagedProjectAsync(projectId, userId);

        if (access.Status != ProjectOperationStatus.Success)
        {
            return new(access.Status);
        }

        if (request.Name is null && request.RepositoryUrl is null)
        {
            return new(
                ProjectOperationStatus.InvalidRequest,
                Message: "Укажите название или ссылку на репозиторий.",
                Field: "project"
            );
        }

        var project = access.Value!;

        if (request.Name is not null)
        {
            var name = request.Name.Trim();

            if (string.IsNullOrWhiteSpace(name))
            {
                return new(
                    ProjectOperationStatus.InvalidRequest,
                    Message: "Название не может состоять из пробелов.",
                    Field: "name"
                );
            }

            var nameExists = await _db.Projects
                .AnyAsync(other => other.Id != projectId && other.Name == name);

            if (nameExists)
            {
                return new(
                    ProjectOperationStatus.Conflict,
                    Message: "ПО с таким названием уже существует."
                );
            }

            project.Name = name;
        }

        if (request.RepositoryUrl is not null)
        {
            var repositoryUrl = request.RepositoryUrl.Trim();

            if (string.IsNullOrWhiteSpace(repositoryUrl))
            {
                return new(
                    ProjectOperationStatus.InvalidRequest,
                    Message: "Ссылка на репозиторий не может быть пустой.",
                    Field: "repositoryUrl"
                );
            }

            project.RepositoryUrl = repositoryUrl;
        }

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(
                ProjectOperationStatus.Conflict,
                Message: "ПО было удалено во время сохранения. Обновите список."
            );
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "IX_Projects_Name"
            })
        {
            return new(
                ProjectOperationStatus.Conflict,
                Message: "ПО с таким названием уже существует.");
        }

        return new(
            ProjectOperationStatus.Success,
            new ProjectDto(
                project.Id,
                project.Name,
                project.RepositoryUrl
            )
        );
    }

    public async Task<ProjectOperationResult<bool>> DeleteAsync(Guid projectId, Guid userId, bool confirm)
    {
        var access = await GetManagedProjectAsync(projectId, userId);

        if (access.Status != ProjectOperationStatus.Success)
        {
            return new(access.Status);
        }

        if (!confirm)
        {
            return new(
                ProjectOperationStatus.InvalidRequest,
                Message: "Подтвердите удаление ПО параметром confirm=true.",
                Field: "confirm"
            );
        }

        _db.Projects.Remove(access.Value!);

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(
                ProjectOperationStatus.NotFound,
                Message: "ПО уже удалено."
            );
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.ForeignKeyViolation
            })
        {
            return new(
                ProjectOperationStatus.Conflict,
                Message: "Связанные данные препятствуют удалению ПО."
            );
        }

        return new(ProjectOperationStatus.Success, true);
    }

    private async Task<ProjectOperationResult<Project>> GetManagedProjectAsync(Guid projectId, Guid userId)
    {
        var user = await _db.Users
            .AsNoTracking()
            .Where(user => user.Id == userId)
            .Select(user => new { user.IsTeacher })
            .SingleOrDefaultAsync();

        if (user is null)
        {
            return new(ProjectOperationStatus.Unauthorized);
        }

        var project = await _db.Projects
            .SingleOrDefaultAsync(project => project.Id == projectId);

        if (project is null)
        {
            return new(ProjectOperationStatus.NotFound);
        }

        if (user.IsTeacher)
        {
            return new(ProjectOperationStatus.Forbidden);
        }

        var isTeamLead = await _db.ProjectMembers
            .OfType<TeamLead>()
            .AnyAsync(member => member.ProjectId == projectId && member.UserId == userId);

        if (!isTeamLead)
        {
            return new(ProjectOperationStatus.Forbidden);
        }

        return new(ProjectOperationStatus.Success, project);
    }
}