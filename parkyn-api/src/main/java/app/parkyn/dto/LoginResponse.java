package app.parkyn.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;

public record LoginResponse(
        @JsonProperty("access_token") String accessToken,
        @JsonProperty("expired_at") OffsetDateTime expiredAt,
        @JsonProperty("refresh_expired_at") OffsetDateTime refreshExpiredAt,
        @JsonProperty("token_type") String tokenType) {
    public LoginResponse(String accessToken, OffsetDateTime expiredAt, OffsetDateTime refreshExpiredAt) {
        this(accessToken, expiredAt, refreshExpiredAt, "Bearer");
    }
}
