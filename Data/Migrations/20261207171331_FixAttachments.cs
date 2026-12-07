using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BugFix.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class FixAttachments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "HistoryEntryId",
                table: "TicketAttachments",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<DateTime>(
                name: "DraftExpiresAtUtc",
                table: "TicketAttachments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "DraftOwnerId",
                table: "TicketAttachments",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_TicketAttachments_DraftExpiresAtUtc",
                table: "TicketAttachments",
                column: "DraftExpiresAtUtc");

            migrationBuilder.CreateIndex(
                name: "IX_TicketAttachments_DraftOwnerId",
                table: "TicketAttachments",
                column: "DraftOwnerId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_TicketAttachments_State",
                table: "TicketAttachments",
                sql: "(\"HistoryEntryId\" IS NULL AND \"DraftOwnerId\" IS NOT NULL AND \"DraftExpiresAtUtc\" IS NOT NULL)\nOR\n(\"HistoryEntryId\" IS NOT NULL AND \"DraftOwnerId\" IS NULL AND \"DraftExpiresAtUtc\" IS NULL)");

            migrationBuilder.AddForeignKey(
                name: "FK_TicketAttachments_ProjectMembers_DraftOwnerId",
                table: "TicketAttachments",
                column: "DraftOwnerId",
                principalTable: "ProjectMembers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_TicketAttachments_ProjectMembers_DraftOwnerId",
                table: "TicketAttachments");

            migrationBuilder.DropIndex(
                name: "IX_TicketAttachments_DraftExpiresAtUtc",
                table: "TicketAttachments");

            migrationBuilder.DropIndex(
                name: "IX_TicketAttachments_DraftOwnerId",
                table: "TicketAttachments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_TicketAttachments_State",
                table: "TicketAttachments");

            migrationBuilder.DropColumn(
                name: "DraftExpiresAtUtc",
                table: "TicketAttachments");

            migrationBuilder.DropColumn(
                name: "DraftOwnerId",
                table: "TicketAttachments");

            migrationBuilder.AlterColumn<Guid>(
                name: "HistoryEntryId",
                table: "TicketAttachments",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
