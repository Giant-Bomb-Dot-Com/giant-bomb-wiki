<?php

namespace MediaWiki\Skin\GiantBomb\Test;

use MediaWikiIntegrationTestCase;
use OutputPage;
use ReflectionMethod;
use RequestContext;
use SkinGiantBomb;
use Title;

/**
 * @covers \SkinGiantBomb::cleanSlugFallback
 * @covers \SkinGiantBomb::getAdsConfig
 * @covers \SkinGiantBomb::onBeforePageDisplay
 */
class SkinGiantBombTest extends MediaWikiIntegrationTestCase {

	private const ENV_VARS = [ 'GA_MEASUREMENT_ID', 'NITRO_SITE_ID', 'NITRO_FORMATS', 'NITRO_PAGES' ];

	private array $savedEnv = [];

	protected function setUp(): void {
		parent::setUp();
		foreach ( self::ENV_VARS as $name ) {
			$this->savedEnv[$name] = getenv( $name );
			putenv( $name );
		}
	}

	protected function tearDown(): void {
		foreach ( $this->savedEnv as $name => $value ) {
			putenv( $value === false ? $name : "$name=$value" );
		}
		parent::tearDown();
	}

	private function headItemsFor( string $titleText ): array {
		if ( str_starts_with( $titleText, 'Games/' ) && !class_exists( \SMW\StoreFactory::class ) ) {
			$this->markTestSkipped( 'needs SemanticMediaWiki' );
		}
		$context = new RequestContext();
		$context->setTitle( Title::newFromText( $titleText ) );
		$out = new OutputPage( $context );
		$skin = $context->getSkin();
		SkinGiantBomb::onBeforePageDisplay( $out, $skin );
		return $out->getHeadItemsArray();
	}

	/**
	 * @dataProvider provideConsentPages
	 */
	public function testConsentScriptInHead( string $titleText ): void {
		putenv( 'GA_MEASUREMENT_ID=G-TEST' );
		$script = $this->headItemsFor( $titleText )['analytics-consent'] ?? '';
		$this->assertStringContainsString( "gtag('consent', 'default'", $script );
		// backslashes survive
		$this->assertStringContainsString( '/(?:^|;\s*)gb_analytics=([01])/', $script );
		$this->assertStringContainsString( "location.hostname !== 'giantbomb.com'", $script );
		$this->assertMatchesRegularExpression( '/region: \[("[A-Z]{2}",?){32}\]/', $script );
		$this->assertStringContainsString( '"(?:^|;\\\\s*)gb_consent', $script );
	}

	/**
	 * @dataProvider provideConsentPages
	 */
	public function testNoConsentScriptWithoutAnalytics( string $titleText ): void {
		$this->assertArrayNotHasKey( 'analytics-consent', $this->headItemsFor( $titleText ) );
	}

	public function provideConsentPages(): array {
		return [
			'game page' => [ 'Games/Consent Test Game' ],
			'plain page' => [ 'Consent Test Page' ],
			'special page' => [ 'Special:RecentChanges' ],
		];
	}

	/**
	 * @dataProvider provideAdsConfig
	 */
	public function testAdsConfig( array $env, array $expected ): void {
		foreach ( $env as $name => $value ) {
			putenv( "$name=$value" );
		}
		$this->assertSame( $expected, SkinGiantBomb::getAdsConfig() );
	}

	public function provideAdsConfig(): array {
		$config = static fn ( $siteId, $formats = [ 'video' ], $pages = null ) => [
			'siteId' => $siteId,
			'formats' => $formats,
			'pages' => $pages,
		];
		return [
			'nothing set' => [ [], $config( '' ) ],
			'empty values' => [
				[ 'NITRO_SITE_ID' => '', 'NITRO_FORMATS' => '', 'NITRO_PAGES' => '' ],
				$config( '' ),
			],
			'digits' => [ [ 'NITRO_SITE_ID' => '2919' ], $config( '2919' ) ],
			'not digits' => [ [ 'NITRO_SITE_ID' => '2919.js?x=' ], $config( '' ) ],
			'both formats' => [
				[ 'NITRO_SITE_ID' => '2919', 'NITRO_FORMATS' => 'video, sidebar' ],
				$config( '2919', [ 'video', 'sidebar' ] ),
			],
			'pages are normalized' => [
				[ 'NITRO_SITE_ID' => '2919', 'NITRO_PAGES' => 'Games/Halo 3, games/Doom' ],
				$config( '2919', [ 'video' ], [ 'Games/Halo_3', 'Games/Doom' ] ),
			],
			'only bad titles means no pages, not all' => [
				[ 'NITRO_SITE_ID' => '2919', 'NITRO_PAGES' => '<bad>' ],
				$config( '2919', [ 'video' ], [] ),
			],
		];
	}

	private function invokeCleanSlug( string $pageTitle, string $prefix ): string {
		global $IP;
		require_once "$IP/skins/GiantBomb/includes/SkinGiantBomb.php";
		$method = new ReflectionMethod( SkinGiantBomb::class, 'cleanSlugFallback' );
		$method->setAccessible( true );
		return $method->invoke( null, $pageTitle, $prefix );
	}

	/**
	 * @dataProvider provideCleanSlugCases
	 */
	public function testCleanSlugFallback( string $pageTitle, string $prefix, string $expected, string $why ): void {
		$this->assertSame( $expected, $this->invokeCleanSlug( $pageTitle, $prefix ), $why );
	}

	public function provideCleanSlugCases(): array {
		return [
			'strips namespace prefix'         => [ 'Games/Doom',                        'Games/',      'Doom',             'simple case' ],
			'strips trailing 5-digit id'      => [ 'Games/Sprout 64629',                'Games/',      'Sprout',           'production-observed disambig' ],
			'strips underscore-form id'       => [ 'Games/Sprout_64629',                'Games/',      'Sprout',           'underscore variant' ],
			'multi-word + disambig id'        => [ 'Games/Diamond Quest 65309',         'Games/',      'Diamond Quest',    'screenshot example' ],
			'preserves 1-digit sequel'        => [ 'Games/Tekken 7',                    'Games/',      'Tekken 7',         '<5 digits => not stripped' ],
			'preserves 2-digit year'          => [ 'Games/Madden 99',                   'Games/',      'Madden 99',        '90s sports titles' ],
			'preserves 4-digit retro number'  => [ 'Games/Halo 2600',                   'Games/',      'Halo 2600',        'Atari 2600 demake' ],
			'preserves 4-digit year'          => [ 'Games/Madden NFL 2008',             'Games/',      'Madden NFL 2008',  'sports year suffix' ],
			'works for Characters prefix'     => [ 'Characters/Hero Guy 99999',         'Characters/', 'Hero Guy',         'same logic, different prefix' ],
			'works for Franchises prefix'     => [ 'Franchises/Strike Series 88888',    'Franchises/', 'Strike Series',    'same logic, franchise prefix' ],
			'no-op when prefix absent'        => [ 'Sprout',                            'Games/',      'Sprout',           'tolerant of unprefixed input' ],
			'underscores converted to spaces' => [ 'Games/Final_Fantasy_VII',           'Games/',      'Final Fantasy VII','underscore -> space' ],
		];
	}
}
