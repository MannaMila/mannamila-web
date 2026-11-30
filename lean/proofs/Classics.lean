import Mathlib

open Finset
open scoped BigOperators

namespace ProofNotebook

--! Infinitely many primes | Number theory | Contradiction | euclid-primes
--@ Given any natural number n, there is a prime larger than n. | State Euclid’s theorem | The existential asks for a prime witness together with a strict lower bound.
theorem euclid_primes (n : ℕ) : ∃ p : ℕ, Nat.Prime p ∧ n < p := by
--@ The number n! + 1 exceeds one, so it has a prime divisor p. | Find a prime factor | exists_prime_and_dvd supplies both primality and divisibility.
  have hpos := Nat.factorial_pos n
  obtain ⟨p, hp, hd⟩ := Nat.exists_prime_and_dvd (n := n.factorial + 1) (by omega)
--@ If p ≤ n, then p divides n! as well. Subtracting the two multiples would make p divide 1. | Rule out every small prime | dvd_add_right cancels the factorial. A prime cannot divide one.
  refine ⟨p, hp, ?_⟩
  by_contra! h
  have hf : p ∣ n.factorial := Nat.dvd_factorial hp.pos h
  exact hp.not_dvd_one ((Nat.dvd_add_right hf).mp hd)

--! Euclid’s lemma | Number theory | Cases | euclids-lemma
--@ If a prime p divides ab and does not divide a, it divides b. | State the claim | The last two binders are evidence for divisibility and its negation.
theorem euclids_lemma (p a b : ℕ) (hp : p.Prime) (h : p ∣ a*b) (ha : ¬p ∣ a) : p ∣ b := by
--@ Primality gives two possibilities: p divides a or p divides b. | Apply the prime-factor property | dvd_mul is an equivalence; mp uses it in the forward direction.
  have alternatives := (hp.dvd_mul.mp h)
--@ The hypothesis eliminates the first possibility. | Eliminate a disjunct | resolve_left takes the negation of the left alternative and returns the right one.
  exact alternatives.resolve_left ha

--! No fraction in lowest terms squares to two | Number theory | Contradiction | square-root-two
--@ Coprime natural numbers a and b cannot satisfy a² = 2b². Thus a reduced fraction cannot represent √2. | Clear the denominator | Coprimality is the reduced-fraction condition; the equation is the result of squaring and clearing denominators.
theorem sqrt_two_reduced (a b : ℕ) (hcop : Nat.Coprime a b) : a^2 ≠ 2*b^2 := by
--@ Suppose the equation holds. Since 2 divides a², primality forces 2 to divide a. Write a = 2k. | Extract a factor of two | dvd_of_dvd_pow reduces divisibility of a power to divisibility of its base.
  intro h
  have ha : 2 ∣ a := Nat.prime_two.dvd_of_dvd_pow (h ▸ dvd_mul_right 2 (b^2))
  obtain ⟨k, hk⟩ := ha
--@ Substituting gives b² = 2k². The same argument makes b even. | Repeat the parity argument | nlinarith cancels the common factor after the substitution.
  have hb2 : b^2 = 2*k^2 := by rw [hk] at h; nlinarith
  have hb : 2 ∣ b := Nat.prime_two.dvd_of_dvd_pow (hb2 ▸ dvd_mul_right 2 (k^2))
--@ Now 2 divides gcd(a,b), which is 1. This is impossible. | Contradict coprimality | dvd_gcd combines the two divisibility witnesses.
  have both := Nat.dvd_gcd (show 2 ∣ a from ⟨k,hk⟩) hb
  rw [hcop.gcd_eq_one] at both
  exact Nat.prime_two.not_dvd_one both

--! Consecutive integers have even product | Number theory | Cases | consecutive-product
--@ For every integer n, the product n(n+1) is even. | Express evenness | A witness k certifies that the product is twice an integer.
theorem consecutive_product (n : ℤ) : ∃ k : ℤ, n*(n+1) = 2*k := by
--@ Divide n by two. Its remainder is either zero or one. | Split by parity | omega handles integer division and remainder by a fixed positive constant.
  have h : n = 2*(n/2) ∨ n = 2*(n/2)+1 := by omega
--@ If n = 2q, take k = q(n+1). If n = 2q+1, take k = n(q+1). | Construct a witness in each case | Each branch supplies a factor and checks the equality by multiplication.
  rcases h with h | h
  · exact ⟨n/2*(n+1), by linear_combination (n+1)*h⟩
  · exact ⟨n*(n/2+1), by linear_combination n*h⟩

--! The Euclidean algorithm | Number theory | Divisibility | euclidean-algorithm
--@ For natural numbers a and b, gcd(a,b) = gcd(b,a mod b). | Identify the invariant | The gcd stays fixed when the larger division problem is replaced by its remainder.
theorem euclidean_step (a b : ℕ) : a.gcd b = b.gcd (a%b) := by
--@ Swap a and b. The defining recurrence of the gcd replaces (b,a) by (a mod b,b). | Apply Euclid’s recurrence | gcd_rec expresses the recursive step of the algorithm as an equality.
  have step : a.gcd b = (a%b).gcd b := (Nat.gcd_comm a b).trans (Nat.gcd_rec b a)
--@ Swap the final pair to put the divisor first. | Use symmetry | trans chains the recurrence with commutativity of the gcd.
  exact step.trans (Nat.gcd_comm _ _)

--! Gauss’s sum of the first n integers | Sums and counting | Induction | triangular-numbers
--@ Twice the sum of the first n positive integers is n(n+1). | Avoid fractions | range n enumerates 0 through n−1, so i+1 enumerates the positive summands.
theorem triangular_numbers (n : ℕ) : 2*(∑ i ∈ range n, (i+1)) = n*(n+1) := by
--@ At n = 0 the sum is empty. For the induction step, separate the new term n+1. | Induct on the upper bound | sum_range_succ exposes the last summand.
  induction n with
  | zero => simp
  | succ n ih =>
    rw [sum_range_succ, Nat.mul_add, ih]
--@ The old contribution n(n+1) plus 2(n+1) factors as (n+1)(n+2). | Close the polynomial identity | ring proves equality by putting both polynomials in normal form.
    ring

--! Odd numbers sum to a square | Sums and counting | Induction | odd-squares
--@ The sum 1 + 3 + ⋯ + (2n−1) equals n², including the empty sum for n = 0. | Index the odd numbers | The summand 2i+1 starts at one when i is zero.
theorem odd_squares (n : ℕ) : (∑ i ∈ range n, (2*i+1)) = n^2 := by
--@ Start with 0 = 0². Appending the next odd integer adds 2n+1 to n². | Use the induction hypothesis | Rewriting with ih replaces the old partial sum by a square.
  induction n with
  | zero => simp
  | succ n ih =>
    rw [sum_range_succ, ih]
--@ The resulting expression is n² + 2n + 1 = (n+1)². | Recognize a square | ring checks the successor identity over natural numbers.
    ring

--! The sum of squares | Sums and counting | Induction | sum-of-squares
--@ Six times the sum of 1² through n² equals n(n+1)(2n+1). | State the integer identity | Multiplying by six removes the denominator from the usual formula.
theorem sum_squares (n : ℕ) : 6*(∑ i ∈ range n, (i+1)^2) = n*(n+1)*(2*n+1) := by
--@ The formula holds for the empty sum. Going from n to n+1 adds six times (n+1)². | Isolate the new square | Distribute six over the enlarged sum and substitute the induction hypothesis.
  induction n with
  | zero => simp
  | succ n ih =>
    rw [sum_range_succ, Nat.mul_add, ih]
--@ Collecting the two terms gives (n+1)(n+2)(2n+3). | Factor the successor expression | ring proves the polynomial factorization without dividing natural numbers.
    ring

--! The finite geometric series | Sums and counting | Induction | geometric-series
--@ For any real r, multiplying 1+r+⋯+rⁿ⁻¹ by r−1 gives rⁿ−1. The formula also holds at r=1. | Use a division-free identity | The exponent n is the number of terms.
theorem geometric_series (r : ℝ) (n : ℕ) : (r-1)*(∑ i ∈ range n, r^i) = r^n-1 := by
--@ The empty sum gives 0 = 1−1. Append rⁿ and distribute the factor r−1. | Extend the partial sum | The induction hypothesis evaluates the old product.
  induction n with
  | zero => simp
  | succ n ih =>
    rw [sum_range_succ, mul_add, ih, pow_succ]
--@ The two occurrences of rⁿ cancel, leaving rⁿr−1. | Cancel the middle terms | ring checks the rearrangement after pow_succ expands the new power.
    ring

--! The pigeonhole principle | Sums and counting | Contradiction | pigeonhole
--@ Any map from n+1 objects to n boxes puts two different objects in the same box. | Model finite sets | Fin n is a type with exactly n elements.
theorem pigeonhole (n : ℕ) (f : Fin (n+1) → Fin n) : ∃ a b, a ≠ b ∧ f a = f b := by
--@ If there were no collision, equal images would always have equal preimages. | Turn absence into injectivity | A pair with equal images and unequal inputs would directly witness the conclusion.
  by_contra no
  have inj : Function.Injective f := by
    intro a b hab
    by_contra hne
    exact no ⟨a,b,hne,hab⟩
--@ An injection cannot increase cardinality from target to source. It would force n+1 ≤ n. | Count the two finite types | card_le_of_injective is the library counting lemma used here.
  have h := Fintype.card_le_of_injective f inj
  simp at h

--! Difference of two squares | Algebra | Factorization | difference-squares
--@ For real a and b, (a−b)(a+b) equals a²−b². | State the identity | Both sides inhabit the real numbers.
theorem difference_squares (a b : ℝ) : (a-b)*(a+b) = a^2-b^2 := by
--@ Distribute each term of the first factor across the second. | Expand the product | calc lists consecutive equalities in the order of the calculation.
  calc
    (a-b)*(a+b) = a*a+a*b-b*a-b*b := by ring
    _ = a^2-b^2 := by ring

--! The binomial square | Algebra | Expansion | binomial-square
--@ Squaring a+b gives a²+2ab+b². | State the expansion | The superscript in mathematical notation is written with ^ in Lean.
theorem binomial_square (a b : ℝ) : (a+b)^2 = a^2+2*a*b+b^2 := by
--@ Write the square as a product. Distributing gives two mixed products ab and ba, which combine to 2ab. | Expand and collect terms | pow_two turns the power into multiplication, then ring collects like terms.
  rw [pow_two]
  ring

--! Sophie Germain’s identity | Algebra | Factorization | sophie-germain
--@ a⁴+4b⁴ factors as (a²−2ab+2b²)(a²+2ab+2b²). | Identify the factors | The two factors differ only in the sign of their middle terms.
theorem sophie_germain (a b : ℤ) : a^4+4*b^4 = (a^2-2*a*b+2*b^2)*(a^2+2*a*b+2*b^2) := by
--@ Add and subtract 4a²b² to write the expression as (a²+2b²)²−(2ab)². | Complete the square | The intermediate equality exposes a difference of squares.
  calc
    a^4+4*b^4 = (a^2+2*b^2)^2-(2*a*b)^2 := by ring
    _ = _ := by ring

--! Vieta’s formulas | Algebra | Expansion | vieta
--@ If r+s = −b and rs = c, then (x−r)(x−s) = x²+bx+c. | Connect roots and coefficients | This is the coefficient identity for a monic quadratic.
theorem vieta (r s b c x : ℝ) (hs : r+s = -b) (hp : r*s=c) : (x-r)*(x-s)=x^2+b*x+c := by
--@ Multiply the factors and collect the coefficient of x. | Expand the factorization | The linear term depends on the sum of the roots; the constant term is their product.
  calc
    (x-r)*(x-s) = x^2-(r+s)*x+r*s := by ring
    _ = x^2+b*x+c := by rw [hs,hp]; ring

--! Completing the square | Algebra | Factorization | discriminant
--@ If ax²+bx+c=0, then (2ax+b)² = b²−4ac. | Identify the discriminant | This identity is the algebraic step behind the quadratic formula.
theorem discriminant (a b c x : ℝ) (h : a*x^2+b*x+c=0) : (2*a*x+b)^2=b^2-4*a*c := by
--@ The difference between the proposed sides is exactly 4a times the original quadratic. | Exhibit a multiple of the hypothesis | linear_combination 4*a*h checks the multiplier and normalizes the resulting polynomial.
  linear_combination 4*a*h

--! Arithmetic–geometric mean | Inequalities | Nonnegative square | am-gm
--@ For nonnegative real a and b, 2√(ab) ≤ a+b. | State two-variable AM–GM | The hypotheses allow us to square the individual square roots.
theorem am_gm (a b : ℝ) (ha : 0 ≤ a) (hb : 0 ≤ b) : 2*Real.sqrt (a*b) ≤ a+b := by
--@ The square (√a−√b)² is nonnegative. | Produce a lower bound | sq_nonneg provides the inequality we will expand.
  have h := sq_nonneg (Real.sqrt a - Real.sqrt b)
--@ Expand, use (√a)²=a and (√b)²=b, and move the cross term to the other side. | Simplify the radicals | sqrt_mul replaces the square root of the product; nlinarith combines the squared identities.
  rw [Real.sqrt_mul ha]
  nlinarith [Real.sq_sqrt ha,Real.sq_sqrt hb]

--! Cauchy–Schwarz in the plane | Inequalities | Nonnegative square | cauchy-schwarz
--@ (ax+by)² ≤ (a²+b²)(x²+y²) for real a,b,x,y. | Bound a dot product | This is the squared two-dimensional Cauchy–Schwarz inequality.
theorem plane_cauchy (a b x y : ℝ) : (a*x+b*y)^2 ≤ (a^2+b^2)*(x^2+y^2) := by
--@ Subtract the left side from the right. Everything cancels except (ay−bx)². | Use Lagrange’s identity | ring certifies the exact algebraic difference.
  have identity : (a^2+b^2)*(x^2+y^2)-(a*x+b*y)^2=(a*y-b*x)^2 := by ring
--@ A square cannot be negative, so the difference has the required sign. | Compare the two sides | linarith uses the identity and the known sign of its right side.
  linarith [sq_nonneg (a*y-b*x)]

--! The triangle inequality on the line | Inequalities | Order bounds | triangle-inequality
--@ For real x,y, the absolute value of their sum is at most |x|+|y|. | Express distance from zero | Lean’s absolute-value notation uses a vertical bar on each side.
theorem triangle_line (x y : ℝ) : |x+y| ≤ |x|+|y| := by
--@ Each of x and y lies between its negative absolute value and its absolute value. | Split the absolute bound | abs_le turns the target into lower and upper inequalities.
  apply abs_le.mpr
--@ Add the lower bounds for the first inequality and the upper bounds for the second. | Combine the bounds | constructor makes two goals; linarith checks each sum.
  constructor
  · linarith [neg_abs_le x,neg_abs_le y]
  · linarith [le_abs_self x,le_abs_self y]

--! Bernoulli’s inequality | Inequalities | Induction | bernoulli
--@ For real x ≥ −1 and natural n, (1+x)ⁿ ≥ 1+nx. | State a power bound | Lean coerces the natural exponent to a real only in the linear expression.
theorem bernoulli (x : ℝ) (hx : -1 ≤ x) (n : ℕ) : 1+(n:ℝ)*x ≤ (1+x)^n := by
--@ The base case is equality. Multiplying the induction hypothesis by 1+x preserves its direction. | Multiply by a nonnegative factor | mul_le_mul_of_nonneg_right requires a separate proof that 1+x ≥ 0.
  induction n with
  | zero => simp
  | succ n ih =>
    have h := mul_le_mul_of_nonneg_right ih (show 0 ≤ 1+x by linarith)
    rw [pow_succ]
    push_cast
--@ Expanding the product introduces the nonnegative extra term nx², which can be discarded. | Drop a nonnegative term | positivity checks the sign of the product of the natural cast and a square.
    have extra : 0 ≤ (n:ℝ)*x^2 := by positivity
    nlinarith

--! The midpoint lies strictly between | Inequalities | Order bounds | midpoint
--@ Between any two distinct ordered real numbers there is another real number. | Prove density of the real order | The two inequalities in the goal share the same existential witness.
theorem midpoint (a b : ℝ) (h : a<b) : ∃ c, a<c ∧ c<b := by
--@ Take c = (a+b)/2. Its distance from either endpoint is (b−a)/2, which is positive. | Give an explicit witness | refine supplies the midpoint; the two holes ask for its lower and upper bounds.
  refine ⟨(a+b)/2, ?_, ?_⟩
  · linarith
  · linarith

--! Cantor’s diagonal argument | Sets and functions | Diagonalization | cantor
--@ No function from a type X to its power set can be onto. | Interpret the power set | A value of type Set X is a subset of X. Surjectivity means every subset is hit.
theorem cantor (X : Type*) (f : X → Set X) : ¬Function.Surjective f := by
--@ Suppose f is onto. Form the diagonal set D of all x that do not belong to f(x). | Define the diagonal set | The predicate after the vertical bar defines membership in D.
  intro surj
  let D : Set X := {x | x ∉ f x}
--@ Some a must satisfy f(a)=D. Then a belongs to D exactly when it does not belong to D. | Evaluate at the chosen preimage | obtain extracts a preimage; rewriting changes f a into D.
  obtain ⟨a, ha⟩ := surj D
  have flip : a ∈ D ↔ a ∉ D := by
    change a ∉ f a ↔ a ∉ D
    rw [ha]
--@ Either choice of membership contradicts this equivalence. | Close the contradiction | tauto checks the propositional contradiction encoded by flip.
  tauto

--! De Morgan’s law for sets | Sets and functions | Element chasing | de-morgan
--@ The complement of a union is the intersection of the two complements. | Translate set operations | The superscript ᶜ is complement in the ambient type.
theorem de_morgan (X : Type*) (A B : Set X) : (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ := by
--@ Fix an element x. Being outside the union means that neither membership alternative holds. | Reduce equality to membership | ext introduces an arbitrary element and replaces set equality by an equivalence.
  ext x
  change (¬(x ∈ A ∨ x ∈ B)) ↔ (x ∉ A ∧ x ∉ B)
--@ Excluding both alternatives is equivalent to excluding each one separately. | Apply propositional logic | tauto discharges both directions of De Morgan’s law.
  tauto

--! Intersection distributes over union | Sets and functions | Cases | distributive-sets
--@ A ∩ (B ∪ C) equals (A ∩ B) ∪ (A ∩ C). | State the distributive law | Intersections become conjunctions of membership conditions.
theorem distributive_sets (X : Type*) (A B C : Set X) : A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C) := by
--@ An element on the left is in A and is either in B or in C. Split on those two alternatives. | Expose the membership conditions | change unfolds the set operations without changing the proposition.
  ext x
  change (x ∈ A ∧ (x ∈ B ∨ x ∈ C)) ↔ ((x ∈ A ∧ x ∈ B) ∨ (x ∈ A ∧ x ∈ C))
--@ This places x in one of the two intersections. Conversely, either intersection puts x in A and in the union. | Prove both inclusions at once | tauto checks the case split in both directions of the equivalence.
  tauto

--! A left inverse implies injectivity | Sets and functions | Cancellation | left-inverse
--@ If g(f(x))=x for every x, then f is injective. | State the cancellation principle | LeftInverse g f is the pointwise equation g (f x) = x.
theorem left_inverse (X Y : Type*) (f : X → Y) (g : Y → X) (inv : Function.LeftInverse g f) : Function.Injective f := by
--@ Suppose f(a)=f(b). Apply g to both sides. | Map an equality | congrArg carries equality through any function.
  intro a b h
  have eq := congrArg g h
--@ The two sides simplify to a and b by the left-inverse hypothesis. | Cancel the composition | simpa uses the pointwise inverse equation to simplify the supplied equality.
  simpa only [inv a, inv b] using eq

--! Uniqueness of inverses | Sets and functions | Equality chain | unique-inverse
--@ If g is a left inverse of f and h is a right inverse of f, then g=h. | Compare two candidate inverses | Left and right inverse assumptions give equations on different domains.
theorem unique_inverse (X Y : Type*) (f : X → Y) (g h : Y → X)
    (left : Function.LeftInverse g f) (right : Function.RightInverse h f) : g = h := by
--@ Fix y. Since f(h(y))=y, we may replace y in g(y) by f(h(y)). | Compare the functions pointwise | funext turns function equality into an equality at each argument.
  funext y
  calc
    g y = g (f (h y)) := congrArg g (right y).symm
    _ = h y := left (h y)

--! Euclid’s Pythagorean triples | Coordinate geometry | Polynomial identity | pythagorean-triples
--@ For integers m and n, put a=m²−n², b=2mn and c=m²+n². Then a²+b²=c². | Parameterize the three sides | This constructs integer solutions of the Pythagorean equation.
theorem pythagorean_triples (m n : ℤ) : (m^2-n^2)^2+(2*m*n)^2=(m^2+n^2)^2 := by
--@ Expanding the left side leaves m⁴+2m²n²+n⁴, exactly the expansion of c². | Compare polynomial coefficients | calc gives the shared expansion and ring verifies each equality.
  calc
    (m^2-n^2)^2+(2*m*n)^2=m^4+2*m^2*n^2+n^4 := by ring
    _=(m^2+n^2)^2 := by ring

--! The parallelogram law | Coordinate geometry | Polynomial identity | parallelogram
--@ The squared diagonals of a parallelogram sum to twice the sum of the squared lengths of two adjacent sides. | Write the diagonals in coordinates | For side vectors (a,b) and (c,d), the diagonals have coordinates given by their sum and difference.
theorem parallelogram (a b c d : ℝ) :
    (a+c)^2+(b+d)^2+((a-c)^2+(b-d)^2)=2*((a^2+b^2)+(c^2+d^2)) := by
--@ In each coordinate, adding the squares of the sum and difference cancels the cross terms. | Prove a one-coordinate identity | The auxiliary identity can be used for either coordinate.
  have coordinate (u v : ℝ) : (u+v)^2+(u-v)^2=2*(u^2+v^2) := by ring
--@ Add the coordinate identities to recover the squared lengths. | Add the two identities | linarith rearranges the terms using the two established equations.
  linarith [coordinate a c, coordinate b d]

--! Thales’ theorem on a diameter | Coordinate geometry | Orthogonality | thales
--@ Let (x,y) lie on the circle of radius r centered at the origin. The vectors to the diameter endpoints (−r,0) and (r,0) have dot product zero. | Express a right angle algebraically | At a point distinct from the endpoints the two nonzero vectors are therefore perpendicular.
theorem thales (r x y : ℝ) (circle : x^2+y^2=r^2) : (-r-x)*(r-x)+(-y)*(-y)=0 := by
--@ Multiply the components and add. The mixed terms cancel, leaving x²+y²−r². | Expand the dot product | ring identifies the expression with the circle equation minus its right-hand side.
  calc
    (-r-x)*(r-x)+(-y)*(-y)=x^2+y^2-r^2 := by ring
    _=0 := by rw [circle]; ring

--! Rational parametrization of the circle | Coordinate geometry | Construction | rational-circle
--@ Every rational t gives a point on the unit circle with coordinates (1−t²)/(1+t²) and 2t/(1+t²). | Construct rational coordinates | The theorem checks the defining circle equation for this pair.
theorem rational_circle (t : ℚ) : ((1-t^2)/(1+t^2))^2+((2*t)/(1+t^2))^2=1 := by
--@ The denominator is positive because t² is nonnegative. | Justify division | A nonzero-denominator proof allows field_simp to clear fractions.
  have pos : 0 < 1+t^2 := by positivity
--@ Clearing denominators leaves (1−t²)²+4t²=(1+t²)². Expanding proves it. | Clear and normalize | field_simp uses pos.ne' before ring checks the remaining polynomial.
  field_simp [pos.ne']
  ring

--! The median-length formula | Coordinate geometry | Symmetry | apollonius
--@ In a triangle with base endpoints (−a,0),(a,0) and third vertex (x,y), the sum of the squared sloping sides is twice the squared median plus twice a². | Put the base midpoint at the origin | The squared median length is x²+y². This is Apollonius’ theorem in coordinates.
theorem apollonius (a x y : ℝ) :
    ((x+a)^2+y^2)+((x-a)^2+y^2)=2*(x^2+y^2)+2*a^2 := by
--@ The horizontal contributions sum to 2x²+2a² because their mixed terms have opposite signs. | Use the midpoint symmetry | The auxiliary equality isolates all dependence on the base.
  have h : (x+a)^2+(x-a)^2=2*x^2+2*a^2 := by ring
--@ Each squared side also contributes y². Collect the two copies to obtain the formula. | Restore the vertical terms | linarith rearranges the auxiliary equality into the goal.
  linarith

end ProofNotebook
