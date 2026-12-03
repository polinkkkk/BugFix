using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BugFix.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddTicketFixData : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string[]>(
                name: "CommitLinks",
                table: "Tickets",
                type: "text[]",
                nullable: false,
                defaultValue: new string[0]);

            migrationBuilder.AddColumn<string>(
                name: "Release",
                table: "Tickets",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CommitLinks",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "Release",
                table: "Tickets");
        }
    }
}
