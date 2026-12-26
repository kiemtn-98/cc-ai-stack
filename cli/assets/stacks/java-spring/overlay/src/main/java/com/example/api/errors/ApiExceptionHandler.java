package com.example.api.errors;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** Every error answers { statusCode, message, error }. Invalid input answers 400. */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException error, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        List<String> messages = error.getBindingResult().getAllErrors().stream()
                .map(item -> (item instanceof FieldError field ? field.getField() : "body") + ": "
                        + item.getDefaultMessage())
                .toList();
        return answer(status.value(), messages, headers);
    }

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException error, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return answer(status.value(), List.of("body: must be a JSON object with the expected types"), headers);
    }

    /** Every other exception Spring knows ends here: unknown path, wrong method, wrong content type... */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception error, Object body, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        if (status.value() == 500) {
            LOG.error(error.getMessage(), error);
        }
        // The reason of a ResponseStatusException is in the exception itself, not in "body".
        Object message = body instanceof ProblemDetail problem ? problem.getDetail() : null;
        if (body == null && error instanceof ErrorResponse response) {
            message = response.getBody().getDetail();
        }
        if (error instanceof NoResourceFoundException && request instanceof ServletWebRequest servlet) {
            message = "Cannot " + servlet.getRequest().getMethod() + " "
                    + servlet.getRequest().getRequestURI();
        }
        return answer(status.value(), message, headers);
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Object> unexpected(Exception error) {
        // An exception of the application may say its status with @ResponseStatus.
        ResponseStatus annotation = AnnotatedElementUtils.findMergedAnnotation(error.getClass(), ResponseStatus.class);
        if (annotation != null && annotation.code() != HttpStatus.INTERNAL_SERVER_ERROR) {
            String reason = annotation.reason().isEmpty() ? null : annotation.reason();
            return answer(annotation.code().value(), reason, HttpHeaders.EMPTY);
        }
        LOG.error(error.getMessage(), error);
        ErrorReporter.report(error);
        return answer(500, null, HttpHeaders.EMPTY);
    }

    private static ResponseEntity<Object> answer(int status, Object message, HttpHeaders headers) {
        return ResponseEntity.status(status).headers(headers).body(ErrorBody.of(status, message));
    }
}
