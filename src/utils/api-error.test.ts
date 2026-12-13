import { describe, expect, it } from "vitest";
import { getErrorMessage, parseErrorResponse, tryParseJson } from "./api-error";

describe("parseErrorResponse", () => {
  it("joins a NestJS ValidationPipe message array instead of falling back to the error label", () => {
    const body = JSON.stringify({
      statusCode: 400,
      message: ["source_id must be a valid UUID", "title should not be empty"],
      error: "Bad Request",
    });

    const error = parseErrorResponse(400, "Bad Request", body);

    expect(error.message).toBe("source_id must be a valid UUID. title should not be empty");
  });
});

describe("tryParseJson", () => {
  it("returns the parsed value for valid JSON", () => {
    expect(tryParseJson('{"message":"Nope"}')).toEqual({ message: "Nope" });
  });

  it("returns undefined for text that is not JSON", () => {
    expect(tryParseJson("Bad Gateway")).toBeUndefined();
  });
});

describe("parseErrorResponse with a body that is not JSON", () => {
  it("uses a short plain-text body as the message", () => {
    const error = parseErrorResponse(502, "Bad Gateway", "upstream timed out");

    expect(error.message).toBe("upstream timed out");
    expect(error.errorData).toBeNull();
  });

  it("keeps the status message when the plain-text body is long", () => {
    const error = parseErrorResponse(500, "Internal Server Error", "x".repeat(250));

    expect(error.message).toBe("Server error. Please try again later");
  });

  it("treats a JSON null body like plain text", () => {
    const error = parseErrorResponse(500, "Internal Server Error", "null");

    expect(error.message).toBe("null");
    expect(error.errorData).toBeNull();
  });

  it.each(['42', '"oops"', "true"])("keeps the status message for the JSON primitive %s", (body) => {
    const error = parseErrorResponse(500, "Internal Server Error", body);

    expect(error.message).toBe("Server error. Please try again later");
    expect(error.errorData).toBeNull();
  });
});

describe("getErrorMessage", () => {
  it("reads the message out of an Error whose message is JSON", () => {
    expect(getErrorMessage(new Error('{"message":"Article not found"}'))).toBe("Article not found");
  });

  it("returns the raw message when it starts like JSON but does not parse", () => {
    expect(getErrorMessage(new Error("{not json"))).toBe("{not json");
  });
});
