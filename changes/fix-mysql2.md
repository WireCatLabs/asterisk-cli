### Security

- **mysql2 3.27.0, for a SQL injection on some database servers**
  ([GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9)). On a MySQL or MariaDB server in the
  `NO_BACKSLASH_ESCAPES` mode, a value in a query could end its quotes and run as SQL. pbx reads the CDR database
  through that call, in a read-only transaction.
