using System.Diagnostics;
using backend.Startup;
using OpenTelemetry.Trace;
using Xunit;

namespace backend.Tests.Startup;

public class TelemetrySamplerTests
{
    private static readonly ActivityTraceId TraceId = ActivityTraceId.CreateRandom();

    [Theory]
    [InlineData(0, SamplingDecision.Drop)]
    [InlineData(1, SamplingDecision.RecordAndSample)]
    public void Requests_FollowTheRatio(double ratio, SamplingDecision expected) =>
        Assert.Equal(expected, Decide(ratio, default, "/api/board"));

    [Fact]
    public void AnIncomingSampledFlag_CannotForceSampling() =>
        Assert.Equal(
            SamplingDecision.Drop,
            Decide(ratio: 0, new ActivityContext(TraceId, ActivitySpanId.CreateRandom(), ActivityTraceFlags.Recorded, isRemote: true), "/api/board"));

    [Fact]
    public void AnIncomingTraceIdChosenToBeSampled_CannotForceSampling()
    {
        // TraceIdRatioBasedSampler samples every id whose first 8 bytes are 0, whatever its ratio; this one samples at random.
        var chosen = ActivityTraceId.CreateFromString("00000000000000004bf92f3577b34da6");
        var parent = new ActivityContext(chosen, ActivitySpanId.CreateRandom(), ActivityTraceFlags.None, isRemote: true);

        var sampled = Enumerable.Range(0, 1000).Count(_ => Decide(0.1, parent, "/api/board") == SamplingDecision.RecordAndSample);

        Assert.InRange(sampled, 1, 499);
    }

    [Fact]
    public void SpansInsideTheProcess_FollowTheirParent()
    {
        var sampledParent = new ActivityContext(TraceId, ActivitySpanId.CreateRandom(), ActivityTraceFlags.Recorded);
        var droppedParent = new ActivityContext(TraceId, ActivitySpanId.CreateRandom(), ActivityTraceFlags.None);

        Assert.Equal(SamplingDecision.RecordAndSample, Decide(ratio: 0, sampledParent, path: null));
        Assert.Equal(SamplingDecision.Drop, Decide(ratio: 1, droppedParent, path: null));
    }

    private static SamplingDecision Decide(double ratio, ActivityContext parent, string? path) =>
        TelemetrySampler.Create(ratio)
            .ShouldSample(new SamplingParameters(
                parent,
                parent == default ? TraceId : parent.TraceId,
                "Microsoft.AspNetCore.Hosting.HttpRequestIn",
                ActivityKind.Server,
                path is null ? null : PathTags(path)))
            .Decision;

    private static KeyValuePair<string, object?>[] PathTags(string path) =>
        [new("http.request.method", "POST"), new("url.path", path)];
}
