# Phase 5 packaged dependency findings

The earlier OSV batch query mapped 74 of 75 libraries in backend/target/sentineliq-backend-1.0.0.jar and returned 31 matches. The omitted library was spring-boot-jarmode-tools. Workspace artifact SHA-256 at readback was AB7E4B2F204CFE6CF414478DA25235BF8DCE4AD74B9840C7D10AF1D1484C001A. This artifact predates the dependency changes. The follow-up full audit was blocked by automatic review. No rebuilt artifact or container image has security clearance.

| Packaged dependency | Dependency path | Remediation target | Application applicability |
| --- | --- | --- | --- |
| Log4j API 2.24.3 | Web starter / logging / log4j-to-slf4j | 2.25.5 | MapMessage JSON serialization has no established application use. |
| Tomcat embed core 10.1.55 | Web starter / embedded Tomcat | 10.1.62 | HTTP server is exposed. No supplied DIGEST, FORM, RewriteValve or strict TLS SNI configuration. Other advisory prerequisites need deployment review. |
| Spring Web MVC 6.2.19 | Web starter / spring-webmvc | 6.2.20+ under enterprise support or a tested supported Boot generation | SSE uses JSON data. No view-fragment streaming or XsltView found. No framework upgrade was selected. |
| pgJDBC 42.7.11 | Direct runtime dependency | 42.7.14 | Supplied Compose URL does not select channelBinding=require. Deployments enforcing it are affected. |
| LZ4 Java 1.10.1 | Spring Kafka / kafka-clients / LZ4 | 1.11.4 | Reachability depends on compressed records, native codec use and platform permissions. |
| snappy-java 1.1.10.5 | Spring Kafka / kafka-clients / snappy-java | 1.1.10.9 | Kafka may consume Snappy-compressed data. Application use of individual affected native APIs is unverified. |
| Jackson core 2.21.4 | Web starter / starter-json / Jackson | 2.21.7 BOM | External JSON is accepted. Reachability of each parser path is unverified. |
| Jackson databind 2.21.4 | Web starter / starter-json / Jackson | 2.21.7 BOM | External JSON reaches databind. Type, annotation and deserializer prerequisites vary by advisory. |

Severity uses the public GitHub advisory or OSV rating. Each row is a package-version match. Targets above require dependency resolution, regression tests, a fresh build and rescan.

| Package | Advisory | Severity |
| --- | --- | --- |
| Log4j API 2.24.3 | [GHSA-qv9r-c865-cp47](https://github.com/advisories/GHSA-qv9r-c865-cp47) | Moderate |
| Tomcat embed core 10.1.55 | [GHSA-5v3h-fjv2-54fg](https://github.com/advisories/GHSA-5v3h-fjv2-54fg) | Moderate |
| Tomcat embed core 10.1.55 | [GHSA-9xv2-5v5q-p794](https://github.com/advisories/GHSA-9xv2-5v5q-p794) | Critical |
| Tomcat embed core 10.1.55 | [GHSA-f525-44xv-f2qj](https://github.com/advisories/GHSA-f525-44xv-f2qj) | Critical |
| Tomcat embed core 10.1.55 | [GHSA-gcx9-497g-6cp6](https://github.com/advisories/GHSA-gcx9-497g-6cp6) | Critical |
| Tomcat embed core 10.1.55 | [GHSA-h3x4-894j-xpx5](https://github.com/advisories/GHSA-h3x4-894j-xpx5) | Critical |
| Tomcat embed core 10.1.55 | [GHSA-h792-v28v-ppgr](https://github.com/advisories/GHSA-h792-v28v-ppgr) | High |
| Tomcat embed core 10.1.55 | [GHSA-mqg3-r7h5-24x4](https://github.com/advisories/GHSA-mqg3-r7h5-24x4) | Critical |
| Spring Web MVC 6.2.19 | [GHSA-j9f9-w8pj-32f8](https://github.com/advisories/GHSA-j9f9-w8pj-32f8) | Critical |
| Spring Web MVC 6.2.19 | [GHSA-pc63-qcmh-9cmg](https://github.com/advisories/GHSA-pc63-qcmh-9cmg) | Critical |
| pgJDBC 42.7.11 | [GHSA-j92g-9f8w-j867](https://github.com/advisories/GHSA-j92g-9f8w-j867) | High |
| LZ4 Java 1.10.1 | [GHSA-343h-94h5-c4wr](https://github.com/advisories/GHSA-343h-94h5-c4wr) | Low |
| LZ4 Java 1.10.1 | [GHSA-4v53-57pg-c464](https://github.com/advisories/GHSA-4v53-57pg-c464) | Moderate |
| LZ4 Java 1.10.1 | [GHSA-6cx8-rjf8-pr8g](https://github.com/advisories/GHSA-6cx8-rjf8-pr8g) | Moderate |
| LZ4 Java 1.10.1 | [GHSA-gm45-99xc-r7wv](https://github.com/advisories/GHSA-gm45-99xc-r7wv) | Moderate |
| LZ4 Java 1.10.1 | [GHSA-mcr4-qmvw-px4g](https://github.com/advisories/GHSA-mcr4-qmvw-px4g) | High |
| LZ4 Java 1.10.1 | [GHSA-xx22-p4ch-683r](https://github.com/advisories/GHSA-xx22-p4ch-683r) | Moderate |
| snappy-java 1.1.10.5 | [GHSA-gwq9-9ffj-mvrv](https://github.com/advisories/GHSA-gwq9-9ffj-mvrv) | High |
| snappy-java 1.1.10.5 | [GHSA-q233-g92q-qxp6](https://github.com/advisories/GHSA-q233-g92q-qxp6) | High |
| snappy-java 1.1.10.5 | [GHSA-xqrx-qh46-34m7](https://github.com/advisories/GHSA-xqrx-qh46-34m7) | Moderate |
| Jackson core 2.21.4 | [GHSA-7hhh-6rmp-j9qf](https://github.com/advisories/GHSA-7hhh-6rmp-j9qf) | High |
| Jackson core 2.21.4 | [GHSA-p6pp-m3f8-5c89](https://github.com/advisories/GHSA-p6pp-m3f8-5c89) | High |
| Jackson databind 2.21.4 | [GHSA-5gvw-p9qm-jgwh](https://github.com/advisories/GHSA-5gvw-p9qm-jgwh) | Moderate |
| Jackson databind 2.21.4 | [GHSA-5jmj-h7xm-6q6v](https://github.com/advisories/GHSA-5jmj-h7xm-6q6v) | Moderate |
| Jackson databind 2.21.4 | [GHSA-cxp5-3px4-pw24](https://github.com/advisories/GHSA-cxp5-3px4-pw24) | High |
| Jackson databind 2.21.4 | [GHSA-gx83-3vf8-gh7j](https://github.com/advisories/GHSA-gx83-3vf8-gh7j) | Moderate |
| Jackson databind 2.21.4 | [GHSA-mhm7-754m-9p8w](https://github.com/advisories/GHSA-mhm7-754m-9p8w) | Moderate |
| Jackson databind 2.21.4 | [GHSA-q4xh-88c3-wmh7](https://github.com/advisories/GHSA-q4xh-88c3-wmh7) | High |
| Jackson databind 2.21.4 | [GHSA-vvgp-rfg2-7rr6](https://github.com/advisories/GHSA-vvgp-rfg2-7rr6) | Moderate |
| Jackson databind 2.21.4 | [GHSA-wjgm-6hv5-3cvf](https://github.com/advisories/GHSA-wjgm-6hv5-3cvf) | Moderate |
| Jackson databind 2.21.4 | [GHSA-wv8q-qhhj-9h54](https://github.com/advisories/GHSA-wv8q-qhhj-9h54) | High |
