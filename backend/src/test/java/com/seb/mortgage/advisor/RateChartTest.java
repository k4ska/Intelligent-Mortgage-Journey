package com.seb.mortgage.advisor;

import static org.assertj.core.api.Assertions.assertThat;

import com.seb.mortgage.bank.OfferCalculator;
import com.seb.mortgage.mockdata.AffordabilityCalculator;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

class RateChartTest {

	@Test
	void theHighlightedPointMatchesAnOfferWithNegativeEuribor() {
		AffordabilityCalculator calculator =
				new AffordabilityCalculator();

		double payment = Math.round(
				calculator.monthlyPayment(160000, 1.15, 25) * 100
		) / 100.0;

		var offer = new OfferCalculator.Offer(
				160000,
				25,
				-0.5,
				1.65,
				1.15,
				payment,
				List.of(),
				LocalDate.of(2026, 12, 31));

		RateChart chart = RateChart.of(offer, calculator);

		assertThat(chart.points())
				.extracting(RateChart.Point::euriborPct)
				.containsExactly(-1.5, -0.5, 0.5, 1.5, 2.5);

		assertThat(chart.points().get(1).today()).isTrue();

		assertThat(chart.points().get(1).monthlyPayment())
				.isEqualTo(payment);
	}
}