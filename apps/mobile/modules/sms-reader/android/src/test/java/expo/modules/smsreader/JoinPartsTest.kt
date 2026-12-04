package expo.modules.smsreader

import org.junit.Assert.assertEquals
import org.junit.Test

class JoinPartsTest {
  @Test
  fun joinsPartsFromOneSenderInOrder() {
    val joined = joinParts(listOf(SmsPart("ENBD", "Purchase of AED 95.00 at ", 1000L), SmsPart("ENBD", "ENOC with card ending 4821.", 1001L)))
    assertEquals(listOf(SmsPart("ENBD", "Purchase of AED 95.00 at ENOC with card ending 4821.", 1000L)), joined)
  }

  @Test
  fun keepsDifferentSendersSeparate() {
    val joined = joinParts(listOf(SmsPart("ENBD", "a", 1L), SmsPart("CHASE", "b", 2L), SmsPart("ENBD", "c", 3L)))
    assertEquals(listOf(SmsPart("ENBD", "ac", 1L), SmsPart("CHASE", "b", 2L)), joined)
  }

  @Test
  fun leavesASingleShortMessageAlone() {
    assertEquals(listOf(SmsPart("ENBD", "hi", 5L)), joinParts(listOf(SmsPart("ENBD", "hi", 5L))))
  }
}
