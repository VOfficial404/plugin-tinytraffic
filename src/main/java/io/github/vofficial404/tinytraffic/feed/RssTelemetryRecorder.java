package io.github.vofficial404.tinytraffic.feed;

import io.github.vofficial404.tinytraffic.client.ConnectionResolver;
import io.github.vofficial404.tinytraffic.client.TinytrafficClient;
import io.github.vofficial404.tinytraffic.client.TinytrafficClient.Event;
import io.github.vofficial404.tinytraffic.client.TinytrafficException;
import io.github.vofficial404.tinytraffic.setting.TrackerSetting;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.StringJoiner;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.web.util.UriUtils;
import reactor.core.publisher.Mono;
import run.halo.app.infra.ExternalUrlSupplier;
import run.halo.app.plugin.ReactiveSettingFetcher;
import run.halo.feed.TelemetryEventInfo;
import run.halo.feed.TelemetryRecorder;

/** Reports tracking pixel loads from PluginFeed as pageviews, preserving explicit campaign sources. */
@Slf4j
@RequiredArgsConstructor
public class RssTelemetryRecorder implements TelemetryRecorder {

    static final String SOURCE = "RSS";

    // Bound the time a slow collector can occupy a worker in Feed's own queue.
    private static final Duration TIMEOUT = Duration.ofSeconds(3);
    private static final Pattern UNESCAPED = Pattern.compile("%(?![0-9a-fA-F]{2})|[^\\x21-\\x7e]+|[\"<>^`{|}]");

    private final ReactiveSettingFetcher settingFetcher;
    private final ConnectionResolver connections;
    private final TinytrafficClient tinytraffic;
    private final ExternalUrlSupplier externalUrl;

    @Override
    public void record(TelemetryEventInfo eventInfo) {
        try {
            send(eventInfo).block(TIMEOUT);
        } catch (RuntimeException e) {
            // Never log visitor details, query strings or exception messages from the network.
            if (e instanceof TinytrafficException failure) {
                log.debug("RSS view rejected by tinytraffic client: {}", failure.getKind());
            } else if (e.getCause() instanceof TimeoutException) {
                log.debug("RSS view cancelled after waiting {} ms for tinytraffic", TIMEOUT.toMillis());
            } else {
                log.debug("RSS view failed: {}", e.getClass().getSimpleName());
            }
        }
    }

    Mono<Void> send(TelemetryEventInfo eventInfo) {
        if (eventInfo == null || StringUtils.isBlank(eventInfo.getUserAgent())) {
            return Mono.empty();
        }
        var page = parsePage(eventInfo.getPageUrl());
        if (page == null) {
            return Mono.empty();
        }
        return TrackerSetting.fetch(settingFetcher)
                .filter(TrackerSetting::isRssTelemetry)
                .mapNotNull(ignored -> resolvePage(page, page.isAbsolute() ? null : externalUrl.getRaw()))
                .flatMap(url -> connections
                        .resolve()
                        .filter(connection -> connection.baseUri() != null && StringUtils.isNotBlank(connection.site()))
                        .flatMap(connection -> {
                            var event = new Event("pageview", url, connection.site(), eventInfo.getReferrer());
                            return tinytraffic.sendEvent(
                                    connection, event, eventInfo.getUserAgent(), eventInfo.getIp());
                        }));
    }

    static String pageUrl(String page, URL siteUrl) {
        var parsed = parsePage(page);
        return parsed == null ? null : resolvePage(parsed, siteUrl);
    }

    private static URI parsePage(String page) {
        if (StringUtils.isBlank(page)
                || page.startsWith("//")
                || page.indexOf('\\') >= 0
                || page.chars().anyMatch(Character::isISOControl)) {
            return null;
        }
        try {
            // WebFlux decodes the Feed path. Escape only raw characters, leaving %HH and delimiters intact.
            var encoded =
                    UNESCAPED.matcher(page).replaceAll(match -> UriUtils.encode(match.group(), StandardCharsets.UTF_8));
            var uri = new URI(encoded);
            if (uri.isAbsolute() ? !isWebPage(uri) : StringUtils.isBlank(uri.getRawPath())) {
                return null;
            }
            return uri;
        } catch (URISyntaxException e) {
            return null;
        }
    }

    private static boolean isWebPage(URI uri) {
        return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                && uri.getHost() != null
                && uri.getRawUserInfo() == null;
    }

    private static String resolvePage(URI page, URL siteUrl) {
        if (!page.isAbsolute()) {
            if (siteUrl == null) {
                return null;
            }
            try {
                var base = siteUrl.toURI();
                if (!isWebPage(base)) {
                    return null;
                }
                page = base.resolve(page);
            } catch (URISyntaxException e) {
                return null;
            }
        }
        // Keep the order, duplicates and escaping of unrelated parameters, including literal '+'.
        var query = new StringJoiner("&");
        boolean hasSource = false;
        for (var parameter : StringUtils.defaultString(page.getRawQuery()).split("&")) {
            if (parameter.isEmpty()) {
                continue;
            }
            if (parameter.equals("utm_source") || parameter.startsWith("utm_source=")) {
                var source = StringUtils.substringAfter(parameter, "=");
                if (UriUtils.decode(source.replace('+', ' '), StandardCharsets.UTF_8)
                        .isBlank()) {
                    continue;
                }
                hasSource = true;
            }
            query.add(parameter);
        }
        if (!hasSource) {
            query.add("utm_source=" + SOURCE);
        }
        var fragment = page.getRawFragment() == null ? "" : "#" + page.getRawFragment();
        return page.getScheme() + "://" + page.getRawAuthority() + page.getRawPath() + "?" + query + fragment;
    }
}
