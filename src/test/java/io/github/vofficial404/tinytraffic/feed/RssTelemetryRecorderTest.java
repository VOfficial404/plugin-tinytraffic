package io.github.vofficial404.tinytraffic.feed;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.github.vofficial404.tinytraffic.client.Connection;
import io.github.vofficial404.tinytraffic.client.ConnectionResolver;
import io.github.vofficial404.tinytraffic.client.TinytrafficClient;
import io.github.vofficial404.tinytraffic.client.TinytrafficClient.Event;
import io.github.vofficial404.tinytraffic.client.TinytrafficException;
import io.github.vofficial404.tinytraffic.client.TinytrafficException.Kind;
import io.github.vofficial404.tinytraffic.setting.TrackerSetting;
import java.net.URI;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import reactor.core.publisher.Mono;
import run.halo.app.infra.ExternalUrlSupplier;
import run.halo.app.plugin.ReactiveSettingFetcher;
import run.halo.feed.TelemetryEventInfo;

@ExtendWith(MockitoExtension.class)
class RssTelemetryRecorderTest {

    private static final String USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
    private static final Connection CONNECTION =
            new Connection(URI.create("https://stats.example.com"), "example.com", "tt_key", false);

    @Mock
    ReactiveSettingFetcher settingFetcher;

    @Mock
    ConnectionResolver connections;

    @Mock
    TinytrafficClient tinytraffic;

    @Mock
    ExternalUrlSupplier externalUrl;

    @InjectMocks
    RssTelemetryRecorder recorder;

    @BeforeEach
    void setUp() throws Exception {
        lenient().when(settingFetcher.fetch(any(), any())).thenReturn(Mono.empty());
        lenient().when(connections.resolve()).thenReturn(Mono.just(CONNECTION));
        lenient()
                .when(externalUrl.getRaw())
                .thenReturn(URI.create("https://example.com").toURL());
        lenient().when(tinytraffic.sendEvent(any(), any(), any(), any())).thenReturn(Mono.empty());
    }

    private static TelemetryEventInfo view() {
        return new TelemetryEventInfo()
                .setPageUrl("/archives/hello-halo")
                .setTitle("Hello Halo")
                .setUserAgent(USER_AGENT)
                .setIp("203.0.113.9")
                .setReferrer("https://reader.example/");
    }

    @Test
    void reportsAViewAsAPageviewFromRss() {
        recorder.record(view());

        verify(tinytraffic)
                .sendEvent(
                        CONNECTION,
                        new Event(
                                "pageview",
                                "https://example.com/archives/hello-halo?utm_source=RSS",
                                "example.com",
                                "https://reader.example/"),
                        USER_AGENT,
                        "203.0.113.9");
    }

    @Test
    void sendsTheDecodedPathFromAFeedPixelExactlyOnce() {
        var pixel = URI.create(
                "https://example.com/plugins/feed/assets/telemetry.gif" + "?url=/archives/%E4%BD%A0%E5%A5%BD%20Halo");
        var request = MockServerHttpRequest.method(org.springframework.http.HttpMethod.GET, pixel)
                .build();
        var decoded = request.getQueryParams().getFirst("url");
        assertThat(decoded).isEqualTo("/archives/你好 Halo");
        recorder.record(view().setPageUrl(decoded));
        verify(tinytraffic)
                .sendEvent(
                        CONNECTION,
                        new Event(
                                "pageview",
                                "https://example.com/archives/%E4%BD%A0%E5%A5%BD%20Halo?utm_source=RSS",
                                "example.com",
                                "https://reader.example/"),
                        USER_AGENT,
                        "203.0.113.9");
    }

    @Test
    void cancelsAStalledReportWithoutFailingTheFeedWorker() {
        var cancelled = new java.util.concurrent.atomic.AtomicBoolean();
        when(tinytraffic.sendEvent(any(), any(), any(), any()))
                .thenReturn(Mono.<Void>never().doOnCancel(() -> cancelled.set(true)));
        recorder.record(view());
        assertThat(cancelled).isTrue();
    }

    @Test
    void reportsNothingWhenSwitchedOff() {
        when(settingFetcher.fetch(TrackerSetting.GROUP, TrackerSetting.class))
                .thenReturn(Mono.just(new TrackerSetting(null, null, null, null, null, null, false)));

        recorder.record(view());

        verifyNoInteractions(externalUrl, connections, tinytraffic);
    }

    @Test
    void skipsRelativePagesWithoutAnExternalAddress() {
        when(externalUrl.getRaw()).thenReturn(null);
        recorder.record(view());
        verifyNoInteractions(connections, tinytraffic);
    }

    @Test
    void reportsNothingUntilTheServerAddressIsConfigured() {
        when(connections.resolve()).thenReturn(Mono.just(new Connection(null, "example.com", null, false)));

        recorder.record(view());

        verify(tinytraffic, never()).sendEvent(any(), any(), any(), any());
    }

    @Test
    void worksWithoutAnApiKey() {
        var withoutKey = new Connection(URI.create("https://stats.example.com"), "example.com", null, false);
        when(connections.resolve()).thenReturn(Mono.just(withoutKey));

        recorder.record(view());

        verify(tinytraffic).sendEvent(any(), any(), any(), any());
    }

    @Test
    void reportsNothingWithoutAUserAgentOrAPage() {
        recorder.record(view().setUserAgent(" "));
        recorder.record(view().setPageUrl(null));
        recorder.record(null);
        recorder.record(view().setPageUrl("ftp://example.com/a"));
        recorder.record(view().setPageUrl("//example.com/a"));

        verifyNoInteractions(settingFetcher, connections, externalUrl, tinytraffic);
    }

    @Test
    void doesNotLetAFailureReachTheRssPlugin() {
        when(tinytraffic.sendEvent(any(), any(), any(), any()))
                .thenReturn(Mono.error(new TinytrafficException(Kind.UNREACHABLE, "down")));

        recorder.record(view());

        verify(tinytraffic).sendEvent(any(), any(), any(), any());
    }

    @Test
    void buildsAnAbsoluteUrlTaggedWithTheSource() throws Exception {
        var site = URI.create("https://example.com").toURL();

        assertThat(RssTelemetryRecorder.pageUrl("/archives/hello", site))
                .isEqualTo("https://example.com/archives/hello?utm_source=RSS");
        assertThat(RssTelemetryRecorder.pageUrl("/archives/hello?page=2", site))
                .isEqualTo("https://example.com/archives/hello?page=2&utm_source=RSS");
        assertThat(RssTelemetryRecorder.pageUrl("/archives/%E4%BD%A0%E5%A5%BD", site))
                .isEqualTo("https://example.com/archives/%E4%BD%A0%E5%A5%BD?utm_source=RSS");
        assertThat(RssTelemetryRecorder.pageUrl("https://other.example/post", site))
                .isEqualTo("https://other.example/post?utm_source=RSS");
        assertThat(RssTelemetryRecorder.pageUrl(
                        "/archives/hello",
                        URI.create("https://example.com/blog/").toURL()))
                .isEqualTo("https://example.com/archives/hello?utm_source=RSS");
    }

    @Test
    void keepsASourceThatIsAlreadyThere() throws Exception {
        assertThat(RssTelemetryRecorder.pageUrl(
                        "/a?utm_source=newsletter",
                        URI.create("https://example.com").toURL()))
                .isEqualTo("https://example.com/a?utm_source=newsletter");
    }

    @Test
    void buildsNoUrlFromWhatIsNotAPage() throws Exception {
        var site = URI.create("https://example.com").toURL();

        assertThat(RssTelemetryRecorder.pageUrl(null, site)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("  ", site)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("/archives/hello", null)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("javascript:alert(1)", site)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("//other.example/a", site)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("https:/missing-host", site)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("?x=1", site)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("#fragment", site)).isNull();
        assertThat(RssTelemetryRecorder.pageUrl("/a\nb", site)).isNull();
    }

    @Test
    void preservesEscapesInDecodedFeedPathsAndQueries() throws Exception {
        var site = URI.create("https://example.com/blog/").toURL();
        assertThat(RssTelemetryRecorder.pageUrl("/a b", site)).isEqualTo("https://example.com/a%20b?utm_source=RSS");
        assertThat(RssTelemetryRecorder.pageUrl("文章/中 文%2f%20%25?x=中 文&x=a+b%26c#节", site))
                .isEqualTo("https://example.com/blog/%E6%96%87%E7%AB%A0/%E4%B8%AD%20%E6%96%87%2f%20%25"
                        + "?x=%E4%B8%AD%20%E6%96%87&x=a+b%26c&utm_source=RSS#%E8%8A%82");
        assertThat(RssTelemetryRecorder.pageUrl("https://example.com/100% 好?utm_source=原%20文", null))
                .isEqualTo("https://example.com/100%25%20%E5%A5%BD?utm_source=%E5%8E%9F%20%E6%96%87");
    }

    @Test
    void replacesOnlyEmptySources() throws Exception {
        var site = URI.create("https://example.com").toURL();
        for (var empty : java.util.List.of("utm_source", "utm_source=", "utm_source=%20", "utm_source=+")) {
            assertThat(RssTelemetryRecorder.pageUrl("/a?" + empty + "&p=1#top", site))
                    .isEqualTo("https://example.com/a?p=1&utm_source=RSS#top");
        }
        assertThat(RssTelemetryRecorder.pageUrl("/a?utm_source=&utm_source=mail", site))
                .isEqualTo("https://example.com/a?utm_source=mail");
    }

    @Test
    void passesThroughReaderAgentAndSkipsSiteLookupForAbsolutePages() {
        recorder.record(view().setPageUrl("https://example.com/中 文").setUserAgent("FeedReader/1.0"));

        verify(externalUrl, never()).getRaw();
        verify(tinytraffic)
                .sendEvent(
                        CONNECTION,
                        new Event(
                                "pageview",
                                "https://example.com/%E4%B8%AD%20%E6%96%87?utm_source=RSS",
                                "example.com",
                                "https://reader.example/"),
                        "FeedReader/1.0",
                        "203.0.113.9");
    }
}
