using System.Diagnostics;
using System.Text.Json;
using OpenTelemetry;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace Workforce.Runtime;

public sealed class MissionTelemetry : IDisposable
{
    private const string SourceName = "AIWorkforce";
    public static readonly ActivitySource Source = new(SourceName);
    private readonly ActivityListener _listener;
    private readonly TracerProvider? _exporter;
    private readonly object _gate = new();

    public MissionTelemetry(string path, string taskId)
    {
        _listener = new ActivityListener
        {
            ShouldListenTo = source => source.Name == SourceName,
            Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
            ActivityStopped = activity =>
            {
                if (!Equals(activity.GetTagItem("workforce.task_id"), taskId))
                {
                    return;
                }

                var span = new
                {
                    trace_id = activity.TraceId.ToString(),
                    span_id = activity.SpanId.ToString(),
                    name = activity.DisplayName,
                    start = activity.StartTimeUtc,
                    duration_ms = activity.Duration.TotalMilliseconds,
                    status = activity.Status.ToString(),
                    tags = activity.TagObjects.ToDictionary(pair => pair.Key, pair => pair.Value)
                };
                lock (_gate)
                {
                    File.AppendAllText(path, JsonSerializer.Serialize(span) + "\n");
                }
            }
        };
        ActivitySource.AddActivityListener(_listener);
        if (!string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT")))
        {
            _exporter = Sdk.CreateTracerProviderBuilder()
                .SetResourceBuilder(ResourceBuilder.CreateDefault().AddService("AIWorkforce"))
                .AddSource(Source.Name)
                .AddOtlpExporter()
                .Build();
        }
    }

    public void Dispose()
    {
        _exporter?.Dispose();
        _listener.Dispose();
    }
}
