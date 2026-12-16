# pull_data.php (OPTIONAL - only needed if you don't have the table dumps)

Retrieves the wiki entity details.

- Run `docker exec <container name> php /var/www/html/maintenance/run.php /var/www/html/maintenance/gb_api_scripts/pull_data.php <resource>`
  - options:
    - apikey: To use an apikey other than the one defined in your `.env` file.
    - id: Targets a specified entity.
    - max: The maximum amount of requests to make. Default is 200. Can not exceed 200.
    - offset: Tells the API the number of entities to skip before pulling.
    - nowait: When set the script will not wait for the 1 hour API request timeout and exit the program.
  - available resources:
    - accessory (dumped)
    - character (dumped - missing relations: requires looping through one at a time)
    - company (dumped - missing relations: requires looping through one at a time)
    - concept (dumped - missing relations: requires looping through one at a time)
    - dlc (dumped)
    - franchise (dumped - missing relations: requires looping through one at a time)
    - game (dumped - missing relations: requires looping through one at a time)
    - game_rating (dumped)
    - genre (dumped)
    - location (dumped)
    - platform (dumped)
    - person (dumped - missing relations: requires looping through one at a time)
    - rating_board (dumped)
    - region (dumped)
    - release (dumped - missing relations: requires looping through one at a time)
    - theme (dumped)
    - thing (alias for object: dumped - missing relations: requires looping through one at a time)

# fill_relations.php (OPTIONAL - too slow)

Retrieves the wiki entity relationships.

- Run `docker exec <container name> php /var/www/html/maintenance/run.php /var/www/html/maintenance/gb_api_scripts/fill_relations.php <resource>`
- Options:
  - apikey: To use an apikey other than the one defined in your `.env` file.
  - id: Targets a specified entity.
  - max: The maximum amount of requests to make. Default is 200. Can not exceed 200.
  - offset: Tells the API the number of entities to skip before pulling.

# target_crawl.php

Crawls through a targeted entity to fill in its relationships and the relationship's relationships. Degree of depth is 1.

- Check https://www.giantbomb.com/api to make sure the Current API Usage is clean.
- Run `docker exec <container name> php /var/www/html/maintenance/run.php /var/www/html/maintenance/gb_api_scripts/target_crawl.php <resource> <id>`
- Options:
  - apikey: To use an apikey other than the one defined in your `.env` file.

# Table dumps

The dumped `gb_api_dump` tables are not kept in the repo (they were ~190MB and nothing in the dev setup uses them). `gb_api_db_init/` only holds the schema. If you need the data, get the `NN_<type>.sql.gz` files from someone who has them and drop them into `gb_api_db_init/` (that pattern is gitignored); `docker-compose.api.yml` loads everything in that folder on first db start.

To make a fresh dump:

- Run `docker exec <db container name> mariadb-dump -u root -p<password> gb_api_dump <main_table> <relation_table1>... > <num>_<type>.sql`
- Edit the resulting sql script to add the line `USE gb_api_dump;`.
- Gzip it and drop it in `gb_api_db_init/`. Don't commit it.
