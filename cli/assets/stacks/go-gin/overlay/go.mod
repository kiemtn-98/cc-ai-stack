module api

go __GO_VERSION__

require (__API_SENTRY_DEPENDENCY__
	github.com/gin-gonic/gin v1.12.0__API_AUTH_DEPENDENCY__
	github.com/pressly/goose/v3 v3.30.2
	gorm.io/driver/postgres v1.6.3
	gorm.io/gorm v1.31.2
	honnef.co/go/tools v0.8.2
)

tool honnef.co/go/tools/cmd/staticcheck
