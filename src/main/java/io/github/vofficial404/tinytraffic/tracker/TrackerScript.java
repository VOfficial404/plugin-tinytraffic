package io.github.vofficial404.tinytraffic.tracker;

import io.github.vofficial404.tinytraffic.TinytrafficUrls;
import io.github.vofficial404.tinytraffic.setting.BasicSetting;
import io.github.vofficial404.tinytraffic.setting.TrackerSetting;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.web.util.HtmlUtils;

/**
 * Builds the tinytraffic tracker tag:
 *
 * <pre>{@code
 * <script defer data-domain="example.com" src="https://stats.example.com/js/script.js"></script>
 * }</pre>
 */
@Slf4j
public final class TrackerScript {

    static final String SCRIPT_PATH = "/js/script.js";

    private TrackerScript() {}

    /** @return the tag, or empty when the tracker is switched off or there is no valid script address */
    public static Optional<String> render(BasicSetting basic, TrackerSetting tracker) {
        if (!tracker.isEnabled()) {
            return Optional.empty();
        }
        var src = override("scriptUrl", tracker.scriptUrl());
        var api = override("apiEndpoint", tracker.apiEndpoint());
        if (src.isEmpty()) {
            var base = TinytrafficUrls.baseUri(basic.endpoint());
            if (base.isEmpty()) {
                return Optional.empty();
            }
            src = base.map(uri -> uri + SCRIPT_PATH);
            // The default script infers only its origin, losing a reverse proxy's path prefix.
            if (api.isEmpty() && !base.get().getRawPath().isEmpty()) {
                api = Optional.of(base.get() + "/api/event");
            }
        }

        var tag = new StringBuilder("<script defer");
        var domain = TinytrafficUrls.normalizeDomain(basic.domain());
        if (domain != null) {
            attribute(tag, "data-domain", domain);
        }
        api.ifPresent(url -> attribute(tag, "data-api", url));
        if (tracker.isHashMode()) {
            tag.append(" data-hash");
        }
        if (!tracker.isOutbound()) {
            attribute(tag, "data-outbound", "false");
        }
        attribute(tag, "src", src.get());
        return Optional.of(tag.append("></script>\n").toString());
    }

    private static Optional<String> override(String field, String value) {
        var reference = TinytrafficUrls.scriptReference(value);
        if (reference.isEmpty() && StringUtils.isNotBlank(value)) {
            log.warn("Invalid tinytraffic tracker.{} address, using the default for this field", field);
        }
        return reference;
    }

    private static void attribute(StringBuilder tag, String name, String value) {
        tag.append(' ')
                .append(name)
                .append("=\"")
                .append(HtmlUtils.htmlEscape(value))
                .append('"');
    }
}
