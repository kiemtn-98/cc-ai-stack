package com.example.api.files;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;

/** Reads FILES_* before anything starts: the container migrates first, and a wrong value must stop it there. */
public class StorageEnvironmentCheck implements EnvironmentPostProcessor {

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        new StorageSettings(environment);
    }
}
