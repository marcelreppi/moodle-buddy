/**
 * A page that hosts the lab may drop the query of a framed popup. The gallery therefore also
 * passes the query as the name of the frame, and it is put back here before anything reads it.
 */
const QUERY_PREFIX = "?"

const hasLostQuery = location.search === "" && window.name.startsWith(QUERY_PREFIX)
if (hasLostQuery) {
  history.replaceState(null, "", window.name)
}
