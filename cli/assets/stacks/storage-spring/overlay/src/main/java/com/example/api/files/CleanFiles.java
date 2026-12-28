package com.example.api.files;

import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/** "java -jar app.jar --spring.profiles.active=clean-files [--dry-run] [--force]": removes what nothing points to. */
@Component
@Profile("clean-files")
class CleanFiles implements ApplicationRunner {

    private static final Logger LOG = LoggerFactory.getLogger(CleanFiles.class);

    private final FileService files;

    CleanFiles(FileService files) {
        this.files = files;
    }

    @Override
    public void run(ApplicationArguments arguments) throws IOException {
        boolean dryRun = arguments.containsOption("dry-run");
        int removed = files.clean(arguments.containsOption("force"), dryRun);
        LOG.info("{} {} files.", dryRun ? "Would remove" : "Removed", removed);
    }
}
