package io.github.vofficial404.tinytraffic.endpoint;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.github.vofficial404.tinytraffic.client.Connection;
import io.github.vofficial404.tinytraffic.client.ConnectionResolver;
import io.github.vofficial404.tinytraffic.client.StatsQuery;
import io.github.vofficial404.tinytraffic.client.TinytrafficClient;
import io.github.vofficial404.tinytraffic.client.TinytrafficException;
import io.github.vofficial404.tinytraffic.client.TinytrafficException.Kind;
import io.github.vofficial404.tinytraffic.client.model.BreakdownResult;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

class StatsEndpointTest {
    private final Connection connection =
            new Connection(URI.create("https://stats.example"), "example.com", "key", false);
    private final ConnectionResolver connections = mock(ConnectionResolver.class);
    private final TinytrafficClient client = mock(TinytrafficClient.class);
    private WebTestClient http;

    @BeforeEach
    void setUp() {
        when(connections.resolve()).thenReturn(Mono.just(connection));
        http = WebTestClient.bindToRouterFunction(new StatsEndpoint(connections, client).endpoint())
                .build();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "aggregate?filter",
                "aggregate?filter=",
                "aggregate?filter=source:&filter",
                "aggregate?period=custom&from=2026-03-01&to=2026-02-28",
                "timeseries?interval=week",
                "breakdown",
                "breakdown?dimension=hostname",
                "breakdown?dimension=page&limit=0",
                "breakdown?dimension=page&limit=1001",
                "breakdown?dimension=page&limit=2147483648",
                "breakdown?dimension=page&limit=1.5"
            })
    void rejectsInvalidParametersBeforeCallingUpstream(String path) {
        http.get().uri(URI.create("/stats/" + path)).exchange().expectStatus().isBadRequest();
        verifyNoInteractions(client);
    }

    @ParameterizedTest
    @CsvSource({"'',10", "&limit=1,1", "&limit=1000,1000"})
    void acceptsEmptySourceAndBoundaryLimits(String suffix, int limit) {
        var query = new StatsQuery("30d", null, null, null, List.of(new StatsQuery.Filter("source", "")));
        when(client.breakdown(connection, "page", query, limit))
                .thenReturn(Mono.just(new BreakdownResult(List.of(), 0)));
        http.get()
                .uri("/stats/breakdown?dimension=page&filter=source:" + suffix)
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.rows")
                .isArray();
    }

    @Test
    void returnsConfigurationStatusButRejectsStatsWithoutCredentials() {
        when(connections.resolve())
                .thenReturn(Mono.just(new Connection(connection.baseUri(), "example.com", null, false)));
        http.get()
                .uri("/stats/site")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.configured")
                .isEqualTo(false);
        http.get().uri("/stats/realtime").exchange().expectStatus().isBadRequest();
        verifyNoInteractions(client);
    }

    @Test
    void emptyPublisherCannotBecomeAnEmptySuccess() {
        when(client.realtime(connection)).thenReturn(Mono.empty());
        http.get().uri("/stats/realtime").exchange().expectStatus().isEqualTo(502);
    }

    @ParameterizedTest
    @CsvSource({
        "BLOCKED_ADDRESS,400", "INVALID_REQUEST,400", "UNAUTHORIZED,502", "NOT_FOUND,404",
        "RATE_LIMITED,429", "TIMEOUT,504", "UNREACHABLE,502", "BAD_RESPONSE,502"
    })
    void translatesUpstreamErrorsIntoConsoleHttpStatuses(Kind kind, int status) {
        when(client.realtime(connection)).thenReturn(Mono.error(new TinytrafficException(kind, "upstream")));
        http.get().uri("/stats/realtime").exchange().expectStatus().isEqualTo(status);
    }
}
