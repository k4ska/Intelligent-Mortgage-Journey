package com.seb.mortgage.advisor;

import java.util.Locale;

/** A browser preference for one advisor turn, never a global or stored agent setting. */
public enum AdvisorLanguage {
    EN("English", "The assistant is offline. Please add an API key."),
    ET("Estonian", "Nõustaja ei ole praegu saadaval. Palun lisa API-võti."),
    RU("Russian", "Консультант сейчас недоступен. Добавьте API-ключ.");

    private final String name;
    private final String offlineReply;

    private static final String RESPONSE_STYLE =
            "Use natural, fluent and grammatically correct language. "
            + "Avoid literal translations from English and awkward sentence structures. "
            + "Write in a friendly, professional and conversational tone. "
            + "Use plain text without Markdown formatting, including bold, italics, "
            + "headings, code fences or Markdown tables. "
            + "Use short paragraphs and simple numbered lists when necessary. ";

    AdvisorLanguage(String name, String offlineReply) {
        this.name = name;
        this.offlineReply = offlineReply;
    }

    /** Missing and unsupported codes preserve the original English behaviour. */
    public static AdvisorLanguage from(String code) {
        return switch (code == null ? "" : code.strip().toLowerCase(Locale.ROOT)) {
            case "et" -> ET;
            case "ru" -> RU;
            default -> EN;
        };
    }

    /** The initial greeting is stored in this language, not translated on display. */
    public String greeting() {
        return switch (this) {
            case EN -> "Hi, how can I help you?";
            case ET -> "Tere! Kuidas saan sind aidata?";
            case RU -> "Здравствуйте! Чем могу помочь?";
        };
    }

    String offlineReply() {
        return offlineReply;
    }

    String instruction() {
        return "Application-selected response language: " + name
                + ". Write the entire user-facing reply and any suggested bank email in " + name
                + ". " + RESPONSE_STYLE
                + "Do not translate quotes passed to tools; copy the user's actual words. "
                + "Keep tool names, keys, documented enum values, yes/no values, glossary topics "
                + "and numeric arguments in their original canonical format. Use a standard English "
                + "employment value when it accurately describes what the user said. "
                + "Use digits, the euro sign and % for financial figures, as in the main instructions. "
                + "Do not change any other mortgage, safety, verification or tool instructions.";
    }

    String verificationInstruction() {
        return " The user-facing response, including any rewrite, must be in " + name
                + ". " + RESPONSE_STYLE
                + "Preserve all other verification requirements.";
    }
}