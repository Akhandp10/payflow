package com.payflow.common;

import org.springframework.stereotype.Component;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.deser.jdk.StringDeserializer;
import tools.jackson.databind.module.SimpleModule;

/**
 * Rejects JSON text that PostgreSQL cannot store as it is: the null character, which would fail
 * with a 500, and half of a Unicode pair, which would silently be saved as "?".
 */
@Component
class SafeTextModule extends SimpleModule {

    SafeTextModule() {
        addDeserializer(String.class, new SafeStringDeserializer());
    }

    private static class SafeStringDeserializer extends StringDeserializer {

        @Override
        public String deserialize(JsonParser parser, DeserializationContext context) {
            String text = super.deserialize(parser, context);
            if (text != null && text.codePoints().anyMatch(SafeStringDeserializer::cannotBeStored)) {
                return context.reportInputMismatch(this, "Text contains characters that are not allowed");
            }
            return text;
        }

        /** codePoints() joins valid pairs, so any surrogate that is left has no partner. */
        private static boolean cannotBeStored(int codePoint) {
            return codePoint == 0 || (codePoint >= Character.MIN_SURROGATE && codePoint <= Character.MAX_SURROGATE);
        }
    }
}
