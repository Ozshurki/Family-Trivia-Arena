using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FamilyTrivia.Infrastructure.BackgroundServices;

/// <summary>
/// Server-authoritative timer loop using <see cref="PeriodicTimer"/> to drive <see cref="ITimeSensitive"/> strategies.
/// </summary>
public sealed class GameTimerBackgroundService : BackgroundService
{
    private static readonly TimeSpan TickInterval = TimeSpan.FromSeconds(1);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<GameTimerBackgroundService> _logger;

    public GameTimerBackgroundService(
        IServiceScopeFactory scopeFactory,
        ILogger<GameTimerBackgroundService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TickInterval);

        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await ProcessTickAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error while processing server-authoritative game timer tick.");
            }
        }
    }

    private async Task ProcessTickAsync(CancellationToken cancellationToken)
    {
        await using var scope = _scopeFactory.CreateAsyncScope();
        var roomRepository = scope.ServiceProvider.GetRequiredService<IRoomRepository>();
        var orchestrator = scope.ServiceProvider.GetRequiredService<GameOrchestrator>();

        var activeRooms = await roomRepository.GetActiveRoomsAsync(cancellationToken);
        var utcNow = DateTimeOffset.UtcNow;

        foreach (var room in activeRooms)
        {
            await orchestrator.ProcessTimerTickAsync(room, utcNow, cancellationToken);
        }
    }
}
