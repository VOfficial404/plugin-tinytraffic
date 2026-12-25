package io.github.vofficial404.tinytraffic.tracker;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.github.vofficial404.tinytraffic.setting.BasicSetting;
import io.github.vofficial404.tinytraffic.setting.TrackerSetting;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.thymeleaf.context.ITemplateContext;
import org.thymeleaf.expression.IExpressionObjects;
import org.thymeleaf.model.IModel;
import org.thymeleaf.model.IModelFactory;
import org.thymeleaf.model.IText;
import reactor.core.publisher.Mono;
import run.halo.app.infra.AnonymousUserConst;
import run.halo.app.plugin.ReactiveSettingFetcher;

@ExtendWith(MockitoExtension.class)
class TrackerHeadProcessorTest {

    @Mock
    ReactiveSettingFetcher settings;

    @Mock
    ITemplateContext context;

    @Mock
    IModel model;

    @InjectMocks
    TrackerHeadProcessor processor;

    private void excludeLoggedIn(boolean exclude) {
        when(settings.fetch(TrackerSetting.GROUP, TrackerSetting.class))
                .thenReturn(Mono.just(new TrackerSetting(true, exclude, null, null, null, null, null)));
    }

    private void identity(Object visitor) {
        var expressions = mock(IExpressionObjects.class);
        when(context.getExpressionObjects()).thenReturn(expressions);
        when(expressions.getObject("authentication")).thenReturn(visitor);
    }

    private void expectScript() {
        when(settings.fetch(BasicSetting.GROUP, BasicSetting.class))
                .thenReturn(Mono.just(new BasicSetting("https://stats.example.com", null)));
        var factory = mock(IModelFactory.class);
        var text = mock(IText.class);
        when(context.getModelFactory()).thenReturn(factory);
        when(factory.createText("<script defer src=\"https://stats.example.com/js/script.js\"></script>\n"))
                .thenReturn(text);

        processor.process(context, model, null).block();

        verify(model).add(text);
    }

    @Test
    void acceptsSpringAnonymousToken() {
        excludeLoggedIn(true);
        identity(mock(AnonymousAuthenticationToken.class));
        expectScript();
    }

    @Test
    void acceptsHaloAnonymousPrincipal() {
        excludeLoggedIn(true);
        var visitor = mock(Authentication.class);
        when(visitor.getName()).thenReturn(AnonymousUserConst.PRINCIPAL);
        identity(visitor);
        expectScript();
    }

    @Test
    void skipsSignedInVisitors() {
        excludeLoggedIn(true);
        identity(
                new org.springframework.security.authentication.TestingAuthenticationToken("admin", null, "ROLE_USER"));
        processor.process(context, model, null).block();
        verifyNoInteractions(model);
    }

    @Test
    void skipsUnknownAndUnavailableIdentitiesWithoutBreakingThePage() {
        excludeLoggedIn(true);
        var expressions = mock(IExpressionObjects.class);
        when(context.getExpressionObjects()).thenReturn(expressions);
        var unknown = mock(Authentication.class);
        when(expressions.getObject("authentication"))
                .thenReturn(null, "unknown", unknown)
                .thenThrow(new IllegalStateException("unavailable"));
        for (int i = 0; i < 4; i++) {
            processor.process(context, model, null).block();
        }
        verifyNoInteractions(model);
        verify(settings, never()).fetch(BasicSetting.GROUP, BasicSetting.class);
    }

    @Test
    void leavesIdentityAloneWhenExclusionIsOff() {
        excludeLoggedIn(false);
        expectScript();
        verify(context, never()).getExpressionObjects();
    }

    @Test
    void skipsInjectionOnSettingsFailure() {
        when(settings.fetch(TrackerSetting.GROUP, TrackerSetting.class))
                .thenReturn(Mono.error(new IllegalStateException("unavailable")));
        processor.process(context, model, null).block();
        verifyNoInteractions(model, context);
    }
}
