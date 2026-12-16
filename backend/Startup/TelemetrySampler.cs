using OpenTelemetry.Trace;

namespace backend.Startup;

/// <summary>
/// Traces a random share of requests.
/// <para>
/// A caller cannot force tracing. The sampled flag of an incoming <c>traceparent</c> is ignored, and so is its trace id:
/// a trace-id sampler would sample a chosen id every time. Spans inside the process follow their parent, so a sampled
/// request keeps its database and HTTP calls.
/// </para>
/// </summary>
internal sealed class TelemetrySampler(double ratio) : Sampler
{
    private static readonly SamplingResult Sample = new(SamplingDecision.RecordAndSample);
    private static readonly SamplingResult Drop = new(SamplingDecision.Drop);

    public static Sampler Create(double ratio)
    {
        var sampler = new TelemetrySampler(ratio);
        return new ParentBasedSampler(sampler, remoteParentSampled: sampler, remoteParentNotSampled: sampler);
    }

    public override SamplingResult ShouldSample(in SamplingParameters samplingParameters) =>
        Random.Shared.NextDouble() < ratio ? Sample : Drop;
}
