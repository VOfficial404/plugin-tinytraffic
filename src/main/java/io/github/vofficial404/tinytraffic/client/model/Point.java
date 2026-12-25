package io.github.vofficial404.tinytraffic.client.model;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import io.swagger.v3.oas.annotations.media.Schema;

/** The metrics of one time bucket. */
@Schema(name = "TinytrafficPoint")
@JsonIgnoreProperties(ignoreUnknown = true)
public record Point(
        @RequiredField
        @Schema(requiredMode = REQUIRED, description = "Start of the bucket in the timezone of the site, no offset")
        String date,

        @RequiredField @Schema(requiredMode = REQUIRED) long visitors,
        @RequiredField @Schema(requiredMode = REQUIRED) long visits,
        @RequiredField @Schema(requiredMode = REQUIRED) long pageviews,

        @RequiredField @Schema(requiredMode = REQUIRED) @JsonAlias("views_per_visit")
        double viewsPerVisit,

        @RequiredField @Schema(requiredMode = REQUIRED) @JsonAlias("bounce_rate")
        double bounceRate,

        @RequiredField @Schema(requiredMode = REQUIRED) @JsonAlias("visit_duration")
        double visitDuration) {}
