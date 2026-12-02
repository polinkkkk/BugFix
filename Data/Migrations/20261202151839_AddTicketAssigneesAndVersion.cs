using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BugFix.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddTicketAssigneesAndVersion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "Version",
                table: "Tickets",
                type: "uuid",
                nullable: false,
                defaultValueSql: "gen_random_uuid()");

            migrationBuilder.CreateTable(
                name: "TicketAssignments",
                columns: table => new
                {
                    TicketId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeveloperId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TicketAssignments", x => new { x.TicketId, x.DeveloperId });
                    table.ForeignKey(
                        name: "FK_TicketAssignments_ProjectMembers_DeveloperId",
                        column: x => x.DeveloperId,
                        principalTable: "ProjectMembers",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_TicketAssignments_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TicketAssignments_DeveloperId",
                table: "TicketAssignments",
                column: "DeveloperId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TicketAssignments");

            migrationBuilder.DropColumn(
                name: "Version",
                table: "Tickets");
        }
    }
}
