<?php
// Moodle configuration for the version matrix. matrix.mjs copies this file into the
// Moodle checkout before the site is installed.
//
// The site answers as https://moodle.example.edu although it is only reachable over
// plain HTTP on a local port: the capture client sends that Host header and sslproxy
// makes Moodle treat the request as HTTPS. Captured pages therefore contain the same
// URLs no matter which port the container was published on.

unset($CFG);
global $CFG;
$CFG = new stdClass();

$CFG->dbtype = 'pgsql';
$CFG->dblibrary = 'native';
$CFG->dbhost = 'db';
$CFG->dbname = 'moodle';
$CFG->dbuser = 'moodle';
$CFG->dbpass = 'moodle';
$CFG->prefix = 'mdl_';
$CFG->dboptions = ['dbpersist' => 0, 'dbport' => '', 'dbsocket' => ''];

$CFG->wwwroot = 'https://moodle.example.edu';
$CFG->sslproxy = true;
// The browser tests open the site in a real browser, which cannot pretend to use HTTPS.
// For them matrix.mjs starts the web container with the plain HTTP address of the site.
if (getenv('MATRIX_WWWROOT')) {
    $CFG->wwwroot = getenv('MATRIX_WWWROOT');
    $CFG->sslproxy = false;
}
$CFG->dataroot = '/var/www/moodledata';
$CFG->admin = 'admin';
$CFG->directorypermissions = 02777;

// Nothing may leave the container.
$CFG->noemailever = true;
$CFG->disableupdatenotifications = true;

require_once(__DIR__ . '/lib/setup.php');
