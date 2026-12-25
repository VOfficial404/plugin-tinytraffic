package io.github.vofficial404.tinytraffic;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import io.github.vofficial404.tinytraffic.client.ConnectionResolver;
import io.github.vofficial404.tinytraffic.client.TinytrafficClient;
import io.github.vofficial404.tinytraffic.endpoint.StatsEndpoint;
import io.github.vofficial404.tinytraffic.feed.RssTelemetryConfiguration;
import io.github.vofficial404.tinytraffic.tracker.TrackerHeadProcessor;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.FilteredClassLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import run.halo.app.extension.ReactiveExtensionClient;
import run.halo.app.infra.ExternalUrlSupplier;
import run.halo.app.plugin.PluginContext;
import run.halo.app.plugin.ReactiveSettingFetcher;
import run.halo.feed.TelemetryRecorder;

class TinytrafficPluginTest {
    private final ApplicationContextRunner context = new ApplicationContextRunner()
            .withBean(PluginContext.class, () -> mock(PluginContext.class))
            .withBean(ReactiveSettingFetcher.class, () -> mock(ReactiveSettingFetcher.class))
            .withBean(ReactiveExtensionClient.class, () -> mock(ReactiveExtensionClient.class))
            .withBean(ExternalUrlSupplier.class, () -> mock(ExternalUrlSupplier.class))
            .withUserConfiguration(
                    TinytrafficPlugin.class,
                    TinytrafficClient.class,
                    ConnectionResolver.class,
                    StatsEndpoint.class,
                    TrackerHeadProcessor.class,
                    RssTelemetryConfiguration.class);

    @Test
    void startsCoreComponentsWithoutFeed() throws Exception {
        try (var loader = new FilteredClassLoader("run.halo.feed")) {
            context.withClassLoader(loader).run(app -> {
                assertThat(app)
                        .hasNotFailed()
                        .hasSingleBean(TrackerHeadProcessor.class)
                        .hasSingleBean(StatsEndpoint.class)
                        .doesNotHaveBean("rssTelemetryRecorder");
                var plugin = app.getBean(TinytrafficPlugin.class);
                plugin.start();
                plugin.stop();
            });
        }
    }

    @Test
    void registersOneRecorderWhenFeedIsAvailable() {
        context.run(app -> assertThat(app).hasNotFailed().hasSingleBean(TelemetryRecorder.class));
    }
}
