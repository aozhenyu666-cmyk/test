package io.github.ccch1mneyyy.dsh_app.fish.live.core

/**
 * Pure-Kotlin RFC 8259 JSON encoder & parser so JVM unit tests never depend on Android's stubbed `org.json`.
 */
object LiveJson {
    fun encode(value: Any?): String = StringBuilder().also { appendValue(it, value) }.toString()

    private fun appendValue(sb: StringBuilder, v: Any?) {
        when (v) {
            null -> sb.append("null")
            is Boolean -> sb.append(if (v) "true" else "false")
            is Number -> {
                val d = v.toDouble()
                if (d.isNaN() || d.isInfinite()) sb.append("null") else sb.append(v.toString())
            }
            is String -> appendString(sb, v)
            is Map<*, *> -> {
                sb.append('{')
                var first = true
                for ((k, elem) in v) {
                    if (k == null) continue
                    if (!first) sb.append(',')
                    first = false
                    appendString(sb, k.toString())
                    sb.append(':')
                    appendValue(sb, elem)
                }
                sb.append('}')
            }
            is Iterable<*> -> {
                sb.append('[')
                var first = true
                for (elem in v) {
                    if (!first) sb.append(',')
                    first = false
                    appendValue(sb, elem)
                }
                sb.append(']')
            }
            else -> appendString(sb, v.toString())
        }
    }

    private fun appendString(sb: StringBuilder, s: String) {
        sb.append('"')
        for (ch in s) {
            when (ch) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> if (ch.code < 0x20) {
                    sb.append("\\u%04x".format(ch.code))
                } else {
                    sb.append(ch)
                }
            }
        }
        sb.append('"')
    }

    fun parse(text: String): Any? = Parser(text).parseRoot()

    private class Parser(private val src: String) {
        private var pos = 0

        fun parseRoot(): Any? {
            skipWs()
            val v = parseValue()
            skipWs()
            if (pos != src.length) throw IllegalArgumentException("Trailing content at $pos")
            return v
        }

        private fun parseValue(): Any? {
            skipWs()
            if (pos >= src.length) throw IllegalArgumentException("Unexpected EOF")
            return when (src[pos]) {
                '{' -> parseObject()
                '[' -> parseArray()
                '"' -> parseString()
                't' -> expectLiteral("true", true)
                'f' -> expectLiteral("false", false)
                'n' -> expectLiteral("null", null)
                '-', in '0'..'9' -> parseNumber()
                else -> throw IllegalArgumentException("Unexpected char '${src[pos]}' at $pos")
            }
        }

        private fun parseObject(): Map<String, Any?> {
            pos++
            skipWs()
            val out = LinkedHashMap<String, Any?>()
            if (peek('}')) {
                pos++
                return out
            }
            while (true) {
                skipWs()
                if (!peek('"')) throw IllegalArgumentException("Expected key at $pos")
                val key = parseString()
                skipWs()
                if (!consume(':')) throw IllegalArgumentException("Expected ':' at $pos")
                val value = parseValue()
                out[key] = value
                skipWs()
                if (consume('}')) return out
                if (!consume(',')) throw IllegalArgumentException("Expected ',' or '}' at $pos")
            }
        }

        private fun parseArray(): List<Any?> {
            pos++
            skipWs()
            val out = ArrayList<Any?>()
            if (peek(']')) {
                pos++
                return out
            }
            while (true) {
                out.add(parseValue())
                skipWs()
                if (consume(']')) return out
                if (!consume(',')) throw IllegalArgumentException("Expected ',' or ']' at $pos")
            }
        }

        private fun parseString(): String {
            if (!consume('"')) throw IllegalArgumentException("Expected '\"' at $pos")
            val sb = StringBuilder()
            while (pos < src.length) {
                val ch = src[pos++]
                if (ch == '"') return sb.toString()
                if (ch == '\\') {
                    if (pos >= src.length) throw IllegalArgumentException("Unterminated escape")
                    when (val esc = src[pos++]) {
                        '"', '\\', '/' -> sb.append(esc)
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            if (pos + 4 > src.length) throw IllegalArgumentException("Invalid \\u escape")
                            val code = src.substring(pos, pos + 4).toInt(16)
                            sb.append(code.toChar())
                            pos += 4
                        }
                        else -> throw IllegalArgumentException("Bad escape \\$esc at ${pos - 1}")
                    }
                } else {
                    sb.append(ch)
                }
            }
            throw IllegalArgumentException("Unterminated string")
        }

        private fun parseNumber(): Number {
            val start = pos
            if (peek('-')) pos++
            while (pos < src.length && src[pos] in '0'..'9') pos++
            var isFloat = false
            if (peek('.')) {
                isFloat = true
                pos++
                while (pos < src.length && src[pos] in '0'..'9') pos++
            }
            if (pos < src.length && (src[pos] == 'e' || src[pos] == 'E')) {
                isFloat = true
                pos++
                if (pos < src.length && (src[pos] == '+' || src[pos] == '-')) pos++
                while (pos < src.length && src[pos] in '0'..'9') pos++
            }
            val raw = src.substring(start, pos)
            return if (isFloat) raw.toDouble() else {
                val l = raw.toLong()
                if (l in Int.MIN_VALUE..Int.MAX_VALUE) l.toInt() else l
            }
        }

        private fun <T> expectLiteral(lit: String, value: T): T {
            if (!src.startsWith(lit, pos)) throw IllegalArgumentException("Expected $lit at $pos")
            pos += lit.length
            return value
        }

        private fun skipWs() {
            while (pos < src.length && src[pos] in " \t\r\n") pos++
        }

        private fun peek(c: Char): Boolean = pos < src.length && src[pos] == c

        private fun consume(c: Char): Boolean {
            if (!peek(c)) return false
            pos++
            return true
        }
    }
}
