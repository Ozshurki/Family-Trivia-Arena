using System.Text.Json;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Strategies;

namespace FamilyTrivia.Tests.Strategies;

public sealed class ScavengerStrategyTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task ClaimFoundAsync_IncrementsScoreAdvancesPromptAndFinishesAtTarget()
    {
        var roomId = Guid.NewGuid();
        var teamA = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "כחולים", Color = "#38bdf8" };
        var teamB = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "ירוקים", Color = "#4edea3" };
        var playerA = new Player { Id = Guid.NewGuid(), RoomId = roomId, TeamId = teamA.Id, Nickname = "עוז", Avatar = "🦁", AgeGroup = AgeGroupType.Kids, IsHost = true };

        var room = new Room
        {
            Id = roomId,
            Code = "7744",
            GameMode = GameModeType.Scavenger,
            Status = RoomStatus.Active,
            Teams = new List<Team> { teamA, teamB },
            Players = new List<Player> { playerA }
        };

        var strategy = new ScavengerStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        for (var i = 0; i < ScavengerStrategy.TargetScore - 1; i++)
        {
            var res = await strategy.ClaimFoundAsync(room, playerA);
            Assert.Equal(RoomStatus.Active, res.NextStatus);
            room.StatePayload = res.UpdatedStatePayload;
        }

        var finish = await strategy.ClaimFoundAsync(room, playerA);
        Assert.Equal(RoomStatus.Finished, finish.NextStatus);
        Assert.Equal(teamA.Id, finish.WinnerTeamId);
        Assert.Equal(ScavengerStrategy.TargetScore, teamA.Score);

        var finalState = JsonSerializer.Deserialize<ScavengerStrategy.ScavengerHuntState>(finish.UpdatedStatePayload, JsonOptions)!;
        Assert.Equal("עוז", finalState.LastClaimedByNickname);
    }
}
