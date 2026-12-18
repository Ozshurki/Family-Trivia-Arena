using System.Text.Json;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Strategies;

namespace FamilyTrivia.Tests.Strategies;

public sealed class MemoryStrategyTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static (Room Room, Team TeamA, Team TeamB, Player PlayerA, Player PlayerB) CreateTestRoom(int gridSize = 16)
    {
        var roomId = Guid.NewGuid();
        var teamA = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "כחולים", Color = "#38bdf8" };
        var teamB = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "ירוקים", Color = "#4edea3" };
        var playerA = new Player { Id = Guid.NewGuid(), RoomId = roomId, TeamId = teamA.Id, Nickname = "עוז", Avatar = "🦁", AgeGroup = AgeGroupType.Kids, IsHost = true };
        var playerB = new Player { Id = Guid.NewGuid(), RoomId = roomId, TeamId = teamB.Id, Nickname = "נועם", Avatar = "🦊", AgeGroup = AgeGroupType.Kids };

        var room = new Room
        {
            Id = roomId,
            Code = "3311",
            GameMode = GameModeType.Memory,
            Status = RoomStatus.Active,
            SettingsPayload = JsonSerializer.Serialize(new { memoryGridSize = gridSize }),
            Teams = new List<Team> { teamA, teamB },
            Players = new List<Player> { playerA, playerB }
        };

        return (room, teamA, teamB, playerA, playerB);
    }

    [Theory]
    [InlineData(16, 4, 8)]
    [InlineData(24, 4, 12)]
    [InlineData(36, 6, 18)]
    public async Task InitializeStateAsync_CreatesConfiguredGridWithPairs(int gridSize, int expectedCols, int expectedPairs)
    {
        var (room, _, _, _, _) = CreateTestRoom(gridSize);
        var strategy = new MemoryStrategy();

        var payload = await strategy.InitializeStateAsync(room);
        var state = JsonSerializer.Deserialize<MemoryStrategy.MemoryBoardState>(payload, JsonOptions)!;

        Assert.Equal(gridSize, state.GridSize);
        Assert.Equal(expectedCols, state.GridColumns);
        Assert.Equal(expectedPairs, state.TotalPairs);
        Assert.Equal(gridSize, state.Cards.Count);
        Assert.All(state.Cards.GroupBy(c => c.Symbol), g => Assert.Equal(2, g.Count()));
    }

    [Fact]
    public async Task FlipPairAsync_MatchesPairsAndFinishesWhenAllRevealed()
    {
        var (room, teamA, _, playerA, _) = CreateTestRoom(16);
        var strategy = new MemoryStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var state = JsonSerializer.Deserialize<MemoryStrategy.MemoryBoardState>(room.StatePayload, JsonOptions)!;
        var pairs = state.Cards.GroupBy(c => c.Symbol).Select(g => g.Select(c => c.Index).ToArray()).ToList();

        for (var i = 0; i < pairs.Count - 1; i++)
        {
            var res = await strategy.FlipPairAsync(room, playerA, pairs[i][0], pairs[i][1]);
            Assert.True(res.Matched);
            Assert.Equal(RoomStatus.Active, res.Transition.NextStatus);
            room.StatePayload = res.Transition.UpdatedStatePayload;
        }

        var finalPair = pairs[^1];
        var finish = await strategy.FlipPairAsync(room, playerA, finalPair[0], finalPair[1]);
        Assert.True(finish.Matched);
        Assert.Equal(RoomStatus.Finished, finish.Transition.NextStatus);
        Assert.Equal(teamA.Id, finish.Transition.WinnerTeamId);
        Assert.Equal(8, teamA.Score);
    }
}
