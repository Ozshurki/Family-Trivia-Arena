using FamilyTrivia.Core.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FamilyTrivia.Infrastructure.BackgroundServices;

/// <summary>
/// Cleans up rooms created on previous days so the database does not accumulate stale rooms.
/// </summary>
public sealed class DailyRoomCleanupBackgroundService : BackgroundService
{
    private static readonly TimeSpan CheckInterval = TimeSpan.FromHours(1);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<DailyRoomCleanupBackgroundService> _logger;

    public DailyRoomCleanupBackgroundService(
        IServiceScopeFactory scopeFactory,
        ILogger<DailyRoomCleanupBackgroundService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await CleanupPreviousDayRoomsAsync(stoppingToken);

        using var timer = new PeriodicTimer(CheckInterval);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await CleanupPreviousDayRoomsAsync(stoppingToken);
        }
    }

    private async Task CleanupPreviousDayRoomsAsync(CancellationToken cancellationToken)
    {
        try
        {
            await using var scope = _scopeFactory.CreateAsyncScope();
            var roomManager = scope.ServiceProvider.GetRequiredService<RoomManager>();

            var startOfToday = new DateTimeOffset(DateTime.Today, DateTimeOffset.Now.Offset);
            var deletedCount = await roomManager.CleanupExpiredRoomsAsync(startOfToday, cancellationToken);

            if (deletedCount > 0)
            {
                _logger.LogInformation("Daily room cleanup removed {DeletedCount} expired rooms.", deletedCount);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // Graceful shutdown.
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during daily room cleanup.");
        }
    }
}
