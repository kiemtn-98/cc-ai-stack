package com.example.api.files;

import org.apache.coyote.http11.AbstractHttp11Protocol;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * An upload that is refused before its body is read (not signed in, account full) still has to be read by Tomcat, or
 * the client gets a broken connection instead of the answer. Tomcat stops at 2 MB by itself.
 */
@Configuration
class StorageServer {

    @Bean
    WebServerFactoryCustomizer<TomcatServletWebServerFactory> refusedUploads(StorageSettings settings) {
        int bytes = (int) Math.min(Integer.MAX_VALUE, 2 * settings.maxBytes());
        return factory -> factory.addConnectorCustomizers(connector -> {
            if (connector.getProtocolHandler() instanceof AbstractHttp11Protocol<?> protocol) {
                protocol.setMaxSwallowSize(bytes);
            }
        });
    }
}
