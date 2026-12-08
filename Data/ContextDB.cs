using BugFix.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace BugFix.Api.Data;

public class ContextDB : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>
{
    public ContextDB(DbContextOptions<ContextDB> options) : base(options) {}

    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectMember> ProjectMembers => Set<ProjectMember>();
    public DbSet<Ticket> Tickets => Set<Ticket>();
    public DbSet<TicketHistoryEntry> TicketHistoryEntries => Set<TicketHistoryEntry>();
    public DbSet<TicketAssignment> TicketAssignments => Set<TicketAssignment>();
    public DbSet<TicketAttachment> TicketAttachments => Set<TicketAttachment>();
    public DbSet<Notification> Notifications => Set<Notification>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Notification>(entity =>
        {
            entity.ToTable("Notifications");

            entity.Property(notification => notification.Type)
                .HasMaxLength(64)
                .IsRequired();

            entity.Property(notification => notification.Message)
                .HasMaxLength(500)
                .IsRequired();

            entity.HasIndex(notification => new
            {
                notification.RecipientUserId,
                notification.CreatedAtUtc,
                notification.Id
            });

            entity.HasOne<AppUser>()
                .WithMany()
                .HasForeignKey(notification => notification.RecipientUserId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(notification => notification.Project)
                .WithMany()
                .HasForeignKey(notification => notification.ProjectId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(notification => notification.TicketHistoryEntry)
                .WithMany()
                .HasForeignKey(notification => notification.TicketHistoryEntryId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<AppUser>()
            .HasIndex(user => user.NormalizedEmail)
            .HasDatabaseName("EmailIndex")
            .IsUnique();

        builder.Entity<Project>(entity =>
        {
            entity.ToTable("Projects");

            entity.HasKey(project => project.Id);

            entity.Property(project => project.Name).IsRequired();

            entity.Property(project => project.RepositoryUrl).IsRequired();

            entity.HasIndex(project => project.Name).IsUnique();
        });

        builder.Entity<ProjectMember>(entity =>
        {
            entity.ToTable("ProjectMembers");

            entity.HasKey(member => member.Id);

            entity.HasIndex(member => new
            {
                member.ProjectId,
                member.UserId
            })
                .IsUnique();

            entity.HasOne(member => member.Project)
                .WithMany(project => project.Members)
                .HasForeignKey(member => member.ProjectId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(member => member.User)
                .WithMany()
                .HasForeignKey(member => member.UserId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasDiscriminator<string>("Role")
                .HasValue<Tester>("Tester")
                .HasValue<Developer>("Developer")
                .HasValue<TeamLead>("TeamLead")
                .HasValue<Teacher>("Teacher");
        });

        builder.Entity<Ticket>(entity =>
        {
            entity.ToTable("Tickets", table =>
            {
                table.HasCheckConstraint(
                    "CK_Tickets_Priority",
                    "\"Priority\" BETWEEN 1 AND 3"
                );

                table.HasCheckConstraint(
                    "CK_Tickets_Status",
                    "\"Status\" IN ('New', 'InProgress', 'InReview', 'Closed')"
                );
            });

            entity.HasKey(ticket => ticket.Id);

            entity.Property(ticket => ticket.Name)
                .HasMaxLength(200)
                .IsRequired();

            entity.Property(ticket => ticket.Description)
                .HasMaxLength(10000)
                .IsRequired();

            entity.Property(ticket => ticket.StepsToReproduce)
                .HasMaxLength(10000)
                .IsRequired();

            entity.Property(ticket => ticket.Status)
                .HasConversion<string>()
                .HasMaxLength(32)
                .IsRequired();

            entity.Property(ticket => ticket.Deadline)
                .HasColumnType("date");

            entity.Property(ticket => ticket.CreatedAtUtc)
                .HasColumnType("timestamp with time zone");

            entity.HasOne(ticket => ticket.Project)
                .WithMany()
                .HasForeignKey(ticket => ticket.ProjectId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(ticket => ticket.Author)
                .WithMany()
                .HasForeignKey(ticket => ticket.AuthorId)
                .OnDelete(DeleteBehavior.NoAction);

            entity.HasIndex(ticket => new
            {
                ticket.ProjectId,
                ticket.CreatedAtUtc
            });

            entity.Property(ticket => ticket.Version)
                .IsConcurrencyToken()
                .HasDefaultValueSql("gen_random_uuid()");

            entity.Property(ticket => ticket.Release)
                .HasMaxLength(100);

            entity.Property(ticket => ticket.CommitLinks)
                .HasColumnType("text[]")
                .HasDefaultValue(Array.Empty<string>())
                .IsRequired();
        });

        builder.Entity<TicketHistoryEntry>(entity =>
        {
            entity.ToTable("TicketHistoryEntries");

            entity.HasKey(entry => entry.Id);

            entity.Property(entry => entry.Action)
                .HasMaxLength(64)
                .IsRequired();

            entity.Property(entry => entry.Details)
                .HasMaxLength(10000)
                .IsRequired();

            entity.Property(entry => entry.CreatedAtUtc)
                .HasColumnType("timestamp with time zone");

            entity.HasOne(entry => entry.Ticket)
                .WithMany(ticket => ticket.History)
                .HasForeignKey(entry => entry.TicketId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(entry => entry.ActorUser)
                .WithMany()
                .HasForeignKey(entry => entry.ActorUserId)
                .OnDelete(DeleteBehavior.NoAction);

            entity.HasIndex(entry => new
            {
                entry.TicketId,
                entry.CreatedAtUtc
            });
        });

        builder.Entity<TicketAttachment>(entity =>
        {
            entity.ToTable("TicketAttachments", table =>
            {
                table.HasCheckConstraint(
                    "CK_TicketAttachments_State",
                    """
                    ("HistoryEntryId" IS NULL AND "DraftOwnerId" IS NOT NULL AND "DraftExpiresAtUtc" IS NOT NULL)
                    OR
                    ("HistoryEntryId" IS NOT NULL AND "DraftOwnerId" IS NULL AND "DraftExpiresAtUtc" IS NULL)
                    """
                );
            });

            entity.HasKey(attachment => attachment.Id);

            entity.Property(attachment => attachment.FileName)
                .HasMaxLength(255)
                .IsRequired();

            entity.HasOne(attachment => attachment.DraftOwner)
                .WithMany()
                .HasForeignKey(attachment => attachment.DraftOwnerId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasIndex(attachment => attachment.DraftExpiresAtUtc);

            entity.Property(attachment => attachment.ContentType)
                .HasMaxLength(100)
                .IsRequired();

            entity.Property(attachment => attachment.Content)
                .HasColumnType("bytea")
                .IsRequired();

            entity.HasOne(attachment => attachment.HistoryEntry)
                .WithMany(entry => entry.Attachments)
                .HasForeignKey(attachment => attachment.HistoryEntryId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<TicketAssignment>(entity =>
        {
            entity.ToTable("TicketAssignments");

            entity.HasKey(assignment => new
            {
                assignment.TicketId,
                assignment.DeveloperId
            });

            entity.HasOne(assignment => assignment.Ticket)
                .WithMany(ticket => ticket.Assignments)
                .HasForeignKey(assignment => assignment.TicketId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(assignment => assignment.Developer)
                .WithMany()
                .HasForeignKey(assignment => assignment.DeveloperId)
                .OnDelete(DeleteBehavior.NoAction);
        });
    }
}